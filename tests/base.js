/* ══════════════════════════════════════════════════════════════════════════
   Une vraie base Postgres pour les essais du mode potes : le fichier
   sql/potes.sql y est installé tel quel, dans un Supabase réduit au
   nécessaire (tests/supabase.sql). Le site et la base sont ainsi essayés
   ensemble, sans copie des règles en JavaScript.

     par défaut           PGlite (Postgres embarqué, npm install)
     PG_ESSAIS=postgres://…  un serveur Postgres (base neuve créée puis jetée),
                          avec le module « pg »
   ══════════════════════════════════════════════════════════════════════════ */
'use strict';
const fs = require('fs');
const path = require('path');

const lire = f => fs.readFileSync(path.join(__dirname, f), 'utf8');

/** Base neuve et vide : {query(sql, params) → lignes, exec(sql) → dernier résultat, fermer()}. */
async function ouvrir() {
  const url = process.env.PG_ESSAIS;
  if (!url) {
    const { PGlite } = require('@electric-sql/pglite');
    const db = new PGlite();
    return {
      nom: 'PGlite',
      query: async (sql, params) => (await db.query(sql, params)).rows,
      exec: async sql => { const r = await db.exec(sql); return r[r.length - 1].rows; },
      fermer: () => db.close()
    };
  }
  const { Client } = require('pg');
  const nom = 'essai_' + process.pid + '_' + Date.now().toString(36);
  const admin = new Client({ connectionString: url });
  await admin.connect();
  // Les rôles sont communs à tout le serveur : ceux d'un essai précédent partent d'abord.
  await admin.query('create database ' + nom);
  const u = new URL(url);
  u.pathname = '/' + nom;
  const c = new Client({ connectionString: String(u) });
  await c.connect();
  return {
    nom: 'Postgres', url: String(u),
    query: async (sql, params) => (await c.query(sql, params)).rows,
    exec: async sql => { const r = await c.query(sql); return (Array.isArray(r) ? r[r.length - 1] : r).rows; },
    fermer: async () => { await c.end(); await admin.query('drop database ' + nom + ' with (force)'); await admin.end(); }
  };
}

/** Supabase réduit, puis sql/potes.sql lancé comme dans le SQL Editor (rôle propriétaire, non superutilisateur). */
async function installer(db, sans) {
  let prelude = lire('supabase.sql');
  if (process.env.PG_ESSAIS) prelude = prelude.replace(/create role (\w+)([^;]*);/g, "do $r$ begin create role $1$2; exception when duplicate_object then null; end $r$;");
  await db.exec(prelude);
  return sans ? null : lancer(db);
}
async function lancer(db) {
  await db.exec('set role proprio');
  try { return await db.exec(lire('../sql/potes.sql')); }
  finally { await db.exec('reset role'); }
}

/** Une base à l'usage : les appels passent un par un, avec le rôle et le jeton de la personne, comme par l'API de Supabase. */
async function base() {
  const db = await ouvrir();
  const controle = await installer(db);
  let suite = Promise.resolve();
  const enFile = f => { const r = suite.then(f, f); suite = r.catch(() => {}); return r; };
  const api = {
    db, controle,
    /** rpc('potes', {geste, p}) : uid null = clé publique seule. Rend {ok, r} ou {ok: false, code, message}. */
    appeler: (uid, geste, p) => enFile(async () => {
      await db.exec('begin');
      try {
        await db.exec('set local role ' + (uid ? 'authenticated' : 'anon'));
        await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(uid ? { sub: uid, role: 'authenticated' } : { role: 'anon' })]);
        const l = await db.query('select public.potes($1, $2::jsonb) as r', [geste, JSON.stringify(p === undefined ? {} : p)]);
        await db.exec('commit');
        return { ok: true, r: l[0].r };
      } catch (e) {
        await db.exec('rollback');
        return { ok: false, code: e.code, message: e.message };
      }
    }),
    // Un essai d'avant a pu prendre la même adresse, dans la même base : elle passe au nouveau compte (chez Supabase, une adresse, un compte).
    compte: (id, email) => enFile(async () => {
      await db.query('update auth.users set email = null where email = $2 and id <> $1', [id, email]);
      await db.query('insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing', [id, email]);
    }),
    /** Écriture d'un pari comme le serveur MatchUp (api/bankroll.js, op upsert). */
    ecrire: (uid, id, data, t) => enFile(() => db.query(
      'insert into public.bankroll_bets as b (user_id, id, data, created_at, updated_at) values ($1, $2, $3::jsonb, coalesce($4::timestamptz, now()), coalesce($5::timestamptz, now())) ' +
      'on conflict (user_id, id) do update set data = excluded.data, updated_at = excluded.updated_at',
      [uid, id, JSON.stringify(data), (t && t.cree) || null, (t && t.maj) || null])),
    retirer: (uid, ids) => enFile(() => db.query('delete from public.bankroll_bets where user_id = $1' + (ids ? ' and id = any ($2)' : ''), ids ? [uid, ids] : [uid])),
    reglages: (uid, data) => enFile(() => db.query('insert into public.bankroll_settings (user_id, data) values ($1, $2::jsonb) on conflict (user_id) do update set data = excluded.data, updated_at = now()', [uid, JSON.stringify(data || {})])),
    sql: (sql, params) => enFile(() => db.query(sql, params)),
    fermer: () => enFile(() => db.fermer())
  };
  return api;
}

module.exports = { base, ouvrir, installer, lancer };
