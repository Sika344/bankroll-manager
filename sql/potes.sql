-- ═══════════════════════════════════════════════════════════════════════════
-- Bankroll Manager — MODE POTES : groupes privés, fil des paris, commentaires,
-- réactions, classement du mois.
--
-- À exécuter UNE FOIS dans Supabase → SQL Editor (copier tout, coller, Run).
-- La dernière requête doit afficher « true » partout. Le relancer ne casse
-- rien et ne perd rien.
--
-- Avant : les tables des paris (sql/bankroll.sql du dépôt MatchUp), déjà en place.
--
-- COMMENT ÇA MARCHE
--   Le site appelle UNE seule fonction, public.potes(geste, p), avec la clé
--   publique et le jeton du compte connecté. Tout le reste vit dans le schéma
--   « potes », que l'API de Supabase n'expose pas : aucune table n'est lisible
--   depuis un navigateur, et chaque geste vérifie qui demande quoi.
--     public.potes        security invoker, une ligne : passe la main à…
--     potes.porte         security definer : reconnaît la personne connectée
--                         (auth.uid()), puis appelle le bon geste (potes.g_…).
--   Rien dans « public » n'est « security definer » (contrôle du fichier
--   sécurité de MatchUp).
--
-- CE QUE LES POTES VOIENT (et jamais plus)
--   Un pari : le match, ce qui est joué, le résultat ; la cote et la mise en
--   UNITÉS si la personne le veut bien ; le bookmaker et les euros seulement
--   si elle les a ouverts. JAMAIS : notes, tipster, confiance, probabilité
--   estimée, solde, ni l'analyse MatchUp photographiée dans le pari (données
--   réservées aux abonnés Premium). Un pari caché n'est pas dans le fil.
--
-- « AVANT MATCH » : heure du SERVEUR (created_at) contre heure du match. Un
--   pari dont le contenu a changé après coup (équipe, marché, cote, mise) perd
--   la mention : le déclencheur potes_choix note l'heure du changement. Écrit à
--   la main, puis relié à son match par le site (js/liens.js) : le même pari ;
--   relié une fois le match commencé, c'est dit (« Match ajouté après le début »).
--
-- MODÉRATION : un commentaire signalé disparaît tout de suite pour la personne
--   qui le signale, et pour tout le groupe dès 2 signalements (ou un seul du
--   créateur du groupe). Pour voir et trancher les signalements DANS LE SITE,
--   nommer un modérateur (à lancer à part, avec l'e-mail de son compte) :
--       select potes.nommer_moderateur('adresse@du-compte');
--
-- RETOUR ARRIÈRE (efface groupes et commentaires, jamais les paris) :
--       drop function if exists public.potes(text, jsonb);
--       drop schema if exists potes cascade;
-- ═══════════════════════════════════════════════════════════════════════════

do $$ begin
  if to_regclass('public.bankroll_bets') is null or to_regclass('public.bankroll_settings') is null then
    raise exception 'Les tables des paris manquent : lancer d''abord sql/bankroll.sql (dépôt MatchUp).';
  end if;
end $$;

create schema if not exists potes;
revoke all on schema potes from public;

-- ── 1. Tables ───────────────────────────────────────────────────────────────

-- Une personne : son pseudo, sa couleur, ce qu'elle montre ({"unites","stats","book","euros"}).
create table if not exists potes.profils (
  user_id   uuid        primary key references auth.users(id) on delete cascade,
  pseudo    text        not null check (char_length(pseudo) between 2 and 20),
  couleur   smallint    not null default 0 check (couleur between 0 and 7),
  montre    jsonb       not null default '{}'::jsonb,
  majeur_le timestamptz not null default now(),        -- a déclaré avoir 18 ans ou plus
  regles    text        not null,                      -- version des règles acceptées
  exclu_le  timestamptz,                               -- accès coupé par la modération
  cree_le   timestamptz not null default now(),
  maj_le    timestamptz not null default now()
);

create table if not exists potes.groupes (
  id       uuid        primary key default gen_random_uuid(),
  nom      text        not null check (char_length(nom) between 2 and 30),
  code     text        not null unique,                -- dans le lien d'invitation
  ouvert   boolean     not null default true,          -- lien actif
  cree_le  timestamptz not null default now()
);

create table if not exists potes.membres (
  groupe     uuid        not null references potes.groupes(id) on delete cascade,
  user_id    uuid        not null references potes.profils(user_id) on delete cascade,
  chef       boolean     not null default false,       -- créateur du groupe (ou le plus ancien, s'il part)
  partage    boolean     not null default true,        -- montre ses paris à ce groupe
  rejoint_le timestamptz not null default now(),
  vu_le      timestamptz not null default now(),       -- dernière ouverture du fil
  primary key (groupe, user_id)
);
create index if not exists membres_personne on potes.membres (user_id);

-- Heures (serveur) : fixe_le, dernier changement de CONTENU d'un pari ; relie_le,
-- son match ajouté à une ligne écrite à la main. Pas de ligne : rien n'a changé
-- depuis son arrivée (bankroll_bets.created_at).
create table if not exists potes.choix (
  user_id  uuid        not null,
  pari_id  text        not null,
  fixe_le  timestamptz not null default now(),
  relie_le timestamptz,
  primary key (user_id, pari_id),
  foreign key (user_id, pari_id) references public.bankroll_bets (user_id, id) on delete cascade
);
alter table potes.choix add column if not exists relie_le timestamptz;

-- Réactions et commentaires : ils partent avec le pari, avec leur auteur, et
-- avec la personne du pari quand elle quitte le groupe.
create table if not exists potes.reactions (
  groupe    uuid        not null,
  pari_user uuid        not null,
  pari_id   text        not null,
  user_id   uuid        not null,
  signe     text        not null check (signe in ('feu', 'bravo', 'rire', 'dur', 'oeil')),
  cree_le   timestamptz not null default now(),
  primary key (groupe, pari_user, pari_id, user_id, signe),
  foreign key (groupe, user_id)     references potes.membres (groupe, user_id) on delete cascade,
  foreign key (groupe, pari_user)   references potes.membres (groupe, user_id) on delete cascade,
  foreign key (pari_user, pari_id)  references public.bankroll_bets (user_id, id) on delete cascade
);
create index if not exists reactions_pari on potes.reactions (pari_user, pari_id);
create index if not exists reactions_auteur on potes.reactions (groupe, user_id);

create table if not exists potes.commentaires (
  id        bigint      generated always as identity primary key,
  groupe    uuid        not null,
  pari_user uuid        not null,
  pari_id   text        not null,
  user_id   uuid        not null,
  texte     text        not null check (char_length(texte) between 1 and 280),
  cree_le   timestamptz not null default now(),
  masque_le timestamptz,                               -- caché à tous (signalements)
  foreign key (groupe, user_id)     references potes.membres (groupe, user_id) on delete cascade,
  foreign key (groupe, pari_user)   references potes.membres (groupe, user_id) on delete cascade,
  foreign key (pari_user, pari_id)  references public.bankroll_bets (user_id, id) on delete cascade
);
create index if not exists commentaires_fil on potes.commentaires (groupe, pari_user, pari_id, id);
create index if not exists commentaires_pari on potes.commentaires (pari_user, pari_id);
create index if not exists commentaires_auteur on potes.commentaires (groupe, user_id);

-- Signalements : le texte est recopié, il reste même si le commentaire est
-- effacé. Gardés un an (ménage à chaque geste qui écrit : potes.frein).
create table if not exists potes.signalements (
  id          bigint      generated always as identity primary key,
  type        text        not null check (type in ('commentaire', 'personne')),
  commentaire bigint      references potes.commentaires(id) on delete set null,
  auteur      uuid        references auth.users(id) on delete set null,   -- la personne signalée
  pseudo      text,
  groupe      uuid        references potes.groupes(id) on delete set null,
  groupe_nom  text,
  texte       text,
  motif       text        not null,
  par         uuid        references auth.users(id) on delete set null,   -- qui signale
  cree_le     timestamptz not null default now(),
  traite_le   timestamptz,
  decision    text
);
create unique index if not exists signalements_une_fois on potes.signalements (par, commentaire) where commentaire is not null;
create index if not exists signalements_commentaire on potes.signalements (commentaire);
create index if not exists signalements_a_traiter on potes.signalements (cree_le) where traite_le is null;

create table if not exists potes.blocages (
  user_id uuid        not null references potes.profils(user_id) on delete cascade,
  cible   uuid        not null references potes.profils(user_id) on delete cascade,
  cree_le timestamptz not null default now(),
  primary key (user_id, cible)
);
create index if not exists blocages_cible on potes.blocages (cible);

-- Freins (commentaires, groupes, signalements) : qui a fait quoi ces deux
-- derniers jours, pas plus (ménage à chaque geste qui écrit : potes.frein).
create table if not exists potes.gestes (
  user_id uuid        not null references auth.users(id) on delete cascade,
  geste   text        not null,
  le      timestamptz not null default now()
);
create index if not exists gestes_qui on potes.gestes (user_id, geste, le);
create index if not exists gestes_vieux on potes.gestes (le);

create table if not exists potes.moderateurs (
  user_id uuid primary key references auth.users(id) on delete cascade
);

-- Le fil lit les paris récents de chaque membre.
create index if not exists bankroll_bets_recents on public.bankroll_bets (user_id, updated_at);

-- ── 2. Outils ───────────────────────────────────────────────────────────────
-- Un pari est écrit par le navigateur de son auteur : rien n'y est supposé
-- bien formé. Une valeur bizarre donne null, jamais une erreur qui couperait
-- le fil de tout le groupe.

create or replace function potes.num(v jsonb) returns numeric language sql immutable as $$
  select case jsonb_typeof(v)
    when 'number' then case when abs((v #>> '{}')::numeric) < 1e14 then (v #>> '{}')::numeric end
    when 'string' then case when (v #>> '{}') ~ '^-?[0-9]{1,12}([.][0-9]{1,8})?$' then (v #>> '{}')::numeric end
  end
$$;

create or replace function potes.vrai(v jsonb) returns boolean language sql immutable as $$
  select coalesce(v = 'true'::jsonb, false)
$$;

create or replace function potes.instant(t text) returns timestamptz language plpgsql stable as $$
begin
  if t is null or t !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}' then return null; end if;
  return t::timestamptz;
exception when others then return null;
end $$;

/* Heure de match : millisecondes depuis 1970 (js/prog.js, js/mu.js). */
create or replace function potes.heure(v jsonb) returns timestamptz language sql immutable as $$
  select case when potes.num(v) between 1e12 and 4e12 then to_timestamp(potes.num(v) / 1000) end
$$;

create or replace function potes.jour_paris(t timestamptz) returns text language sql stable as $$
  select to_char(t at time zone 'Europe/Paris', 'YYYY-MM-DD')
$$;

/* Texte court, sur une ligne, sans caractère de contrôle ; null si vide. */
create or replace function potes.court(t text, n int) returns text language sql immutable as $$
  select nullif(left(btrim(regexp_replace(t, '[\u0001-\u001f\u007f\s]+', ' ', 'g')), n), '')
$$;

create or replace function potes.uuid_de(t text) returns uuid language sql immutable as $$
  select case when t ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then t::uuid end
$$;

/* « Léo », « leo » et « L.é.o » : le même pseudo. */
create or replace function potes.plat(t text) returns text language sql immutable as $$
  select regexp_replace(translate(lower(translate(t, 'ÀÂÄÁÃÅÇÉÈÊËÍÌÎÏÑÓÒÔÖÕÚÙÛÜÝŸŒÆ', 'aaaaaaceeeeiiiinooooouuuuyyoa')),
    'àâäáãåçéèêëíìîïñóòôöõúùûüýÿœæ', 'aaaaaaceeeeiiiinooooouuuuyyoa'), '[ ._''’-]+', '', 'g')
$$;

/* Lien ou nom de site : refusé partout (pas de pub, pas de pronos vendus). */
create or replace function potes.lien(t text) returns boolean language sql immutable as $$
  select t ~* '(https?:|www[.]|(^|[^a-z0-9])t[.]me|[a-z0-9-]{2,}[.](com|fr|net|org|io|me|gg|bet|be|ly|tv|app|shop|link|club|info|eu|ch|ca|co|xyz|site|online)([^a-z0-9]|$))'
$$;

/* Pseudo ou nom de groupe acceptable ? Ni signe de balisage, ni caractère invisible. */
create or replace function potes.nom_ok(t text, mini int, maxi int) returns boolean language sql immutable as $$
  select t is not null and char_length(t) between mini and maxi and not potes.lien(t)
    and t !~ '[<>"/\\@#:;{}\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]' and char_length(potes.plat(t)) >= mini
$$;

create or replace function potes.montre(j jsonb, cle text) returns boolean language sql immutable as $$
  select case when jsonb_typeof(j -> cle) = 'boolean' then (j ->> cle)::boolean else cle in ('unites', 'stats') end
$$;

/* Bloqués : aucun des deux ne voit plus l'autre. */
create or replace function potes.bloques(a uuid, b uuid) returns boolean language sql stable as $$
  select exists (select 1 from potes.blocages x where (x.user_id = a and x.cible = b) or (x.user_id = b and x.cible = a))
$$;

/* Les gestes d'une même personne passent un par un (double clic, deux onglets). */
create or replace function potes.verrou(moi uuid) returns void language sql volatile as $$
  select pg_advisory_xact_lock(hashtext('potes'), hashtext(moi::text))
$$;
create or replace function potes.frein(moi uuid, quoi text, maxi int, duree interval) returns void language plpgsql as $$
begin
  perform potes.verrou(moi);
  delete from potes.gestes x where x.le < now() - interval '2 days';
  delete from potes.signalements s where s.cree_le < now() - interval '1 year';
  if (select count(*) from potes.gestes x where x.user_id = moi and x.geste = quoi and x.le > now() - duree) >= maxi then
    raise exception 'trop_vite';
  end if;
  insert into potes.gestes (user_id, geste) values (moi, quoi);
end $$;

-- ── 3. Un pari, vu par le groupe ────────────────────────────────────────────

create or replace function potes.regle(st text) returns boolean language sql immutable as $$
  select coalesce(st in ('won', 'lost', 'halfwon', 'halflost', 'void', 'cashout'), false)
$$;

/* Mise et gain : les mêmes calculs que le site (js/stats.js, betProfit et realStake),
   remboursement offert par le bookmaker (« cashback ») compris une fois le pari réglé. */
create or replace function potes.mise(d jsonb) returns numeric language sql immutable as $$
  select case when potes.vrai(d -> 'isFreebet') then 0 else greatest(coalesce(potes.num(d -> 'stake'), 0), 0) end
$$;
create or replace function potes.gain(d jsonb) returns numeric language sql immutable as $$
  select case d ->> 'status'
    when 'won'      then x.s * (x.o - 1)
    when 'lost'     then -x.r
    when 'halfwon'  then x.s * (x.o - 1) / 2
    when 'halflost' then -x.r / 2
    when 'cashout'  then coalesce(potes.num(d -> 'cashoutAmount'), 0) - x.r
    else 0 end + case when potes.regle(d ->> 'status') then greatest(coalesce(potes.num(d -> 'cashback'), 0), 0) else 0 end
  from (select greatest(coalesce(potes.num(d -> 'stake'), 0), 0) as s, potes.mise(d) as r,
               coalesce(nullif(potes.num(d -> 'settledOdds'), 0), nullif(potes.num(d -> 'totalOdds'), 0), 0) as o) x
$$;

/* 1 unité : celle des réglages, sinon la mise habituelle (médiane des 30 dernières). */
create or replace function potes.unite(qui uuid) returns numeric language sql stable as $$
  select coalesce(
    (select case when potes.num(s.data -> 'unitValue') > 0 then potes.num(s.data -> 'unitValue') end
       from public.bankroll_settings s where s.user_id = qui),
    (select nullif(percentile_cont(0.5) within group (order by y.m), 0)::numeric
       from (select potes.mise(x.data) as m
               from (select b.data from public.bankroll_bets b where b.user_id = qui order by b.created_at desc limit 80) x
              where coalesce(x.data ->> 'kind', '') <> 'mvt' and potes.mise(x.data) > 0 limit 30) y))
$$;

create or replace function potes.lignes_de(d jsonb) returns jsonb language sql immutable as $$
  select case when jsonb_typeof(d -> 'selections') = 'array' then d -> 'selections' else '[]'::jsonb end
$$;

/* Une ligne du ticket : le match et ce qui est joué. L'analyse MatchUp (mu) et
   les cotes du programme (ev) n'en sortent jamais : seulement la référence du
   match, pour que le site le retrouve chez quelqu'un qui y a droit. */
create or replace function potes.ligne(s jsonb, cotes boolean) returns jsonb language sql stable as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'event',  potes.court(s ->> 'event', 120),
    'market', potes.court(s ->> 'market', 120),
    'pick',   potes.court(s ->> 'pick', 160),
    'sport',  potes.court(case when jsonb_typeof(s -> 'mu') = 'object' then 'Tennis' else s ->> 'sport' end, 40),
    'comp',   potes.court(s ->> 'comp', 80),
    'result', potes.court(s ->> 'result', 12),
    'odds',   case when cotes then potes.num(s -> 'odds') end,
    'mk',     case when jsonb_typeof(s -> 'mk') = 'object' and length((s -> 'mk')::text) <= 400 then s -> 'mk' end,
    'debut',  (extract(epoch from coalesce(potes.heure(s -> 'mu' -> 'start'), potes.heure(s -> 'ev' -> 'start'))) * 1000)::bigint,
    'ref',    case when s -> 'ev' ->> 'id' is not null then 'ev:' || left(s -> 'ev' ->> 'id', 80)
                   when s -> 'mu' ->> 'id' is not null then 'mu:' || left(s -> 'mu' ->> 'src', 10) || ':' || left(s -> 'mu' ->> 'id', 80) end))
$$;
create or replace function potes.lignes(d jsonb, cotes boolean) returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(potes.ligne(x.s, cotes) order by x.n), '[]'::jsonb)
    from jsonb_array_elements(potes.lignes_de(d)) with ordinality as x(s, n) where x.n <= 20
$$;

/* « Buteur : Mbappé », « PSG + 2 autres » : pour parler d'un pari en une ligne. */
create or replace function potes.titre(d jsonb) returns text language sql immutable as $$
  select case when jsonb_array_length(potes.lignes_de(d)) > 1 then 'Combiné, ' || jsonb_array_length(potes.lignes_de(d)) || ' lignes'
    else coalesce(potes.court(potes.lignes_de(d) -> 0 ->> 'pick', 80), potes.court(potes.lignes_de(d) -> 0 ->> 'event', 80), 'Pari') end
$$;

/* Le match d'une ligne reliée (programme tous sports, MatchUp) ; écrite à la main : null. */
create or replace function potes.ref(s jsonb) returns text language sql immutable as $$
  select coalesce(s -> 'ev' ->> 'id', (s -> 'mu' ->> 'src') || ':' || (s -> 'mu' ->> 'id'))
$$;
/* Ce qui fait le pari : matchs, marchés, cotes, mise. Ni le statut, ni les
   notes, ni l'horaire (un match reporté n'est pas un changement d'avis). */
create or replace function potes.essentiel_ligne(s jsonb, d jsonb) returns jsonb language sql immutable as $$
  select jsonb_build_array(coalesce(potes.ref(s), s ->> 'event'),
    case when s -> 'mk' ->> 'type' <> 'other' then s -> 'mk' else jsonb_build_array(s -> 'market', s -> 'pick') end,
    s -> 'odds', case when potes.ref(s) is null then d -> 'eventDate' end)
$$;
create or replace function potes.essentiel(d jsonb) returns jsonb language sql immutable as $$
  select jsonb_build_array(d -> 'stake', d -> 'totalOdds', d -> 'isFreebet',
    (select jsonb_agg(potes.essentiel_ligne(x.s, d) order by x.n) from jsonb_array_elements(potes.lignes_de(d)) with ordinality as x(s, n)))
$$;
/* Le même marché, camps échangés : l'affiche était écrite à l'envers (flip, js/markets.js). */
create or replace function potes.envers(mk jsonb) returns jsonb language sql immutable as $$
  select mk || jsonb_strip_nulls(jsonb_build_object(
    'side',  case mk ->> 'side' when 'A' then 'B' when 'B' then 'A' end,
    'dc',    case mk ->> 'dc' when '1X' then 'X2' when 'X2' then '1X' end,
    'mf',    translate(mk ->> 'mf', 'AB', 'BA'),
    'line',  case when mk ->> 'type' = 'hcp3' then -potes.num(mk -> 'line') end,
    'score', case when mk ->> 'type' = 'score' and mk ->> 'score' ~ '^[0-9]+-[0-9]+$' then split_part(mk ->> 'score', '-', 2) || '-' || split_part(mk ->> 'score', '-', 1) end))
$$;
/* Une ligne écrite à la main a trouvé son match (js/liens.js), rien d'autre n'a changé. */
create or replace function potes.relie(a jsonb, b jsonb) returns boolean language sql immutable as $$
  select jsonb_build_array(a -> 'stake', a -> 'totalOdds', a -> 'isFreebet') = jsonb_build_array(b -> 'stake', b -> 'totalOdds', b -> 'isFreebet')
    and jsonb_array_length(potes.lignes_de(a)) = jsonb_array_length(potes.lignes_de(b))
    and not exists (
      select 1 from jsonb_array_elements(potes.lignes_de(a)) with ordinality as x(s, n)
        join jsonb_array_elements(potes.lignes_de(b)) with ordinality as y(s, n) on y.n = x.n
        cross join lateral (select potes.essentiel_ligne(x.s, a) as v, potes.essentiel_ligne(y.s, b) as w) e
       where e.v <> e.w and not (potes.ref(x.s) is null and potes.ref(y.s) is not null
         and e.v -> 2 = e.w -> 2 and (e.v -> 1 = e.w -> 1 or potes.envers(e.v -> 1) = e.w -> 1)))
$$;

/* « avant » : posé avant le début, et pas touché depuis. « relie » : pareil, mais
   son match n'a été ajouté qu'après le début. « modifie » : changé après le début.
   « apres » : noté après, d'après l'appareil de son auteur lui-même.
   Sinon null : on ne sait pas, on ne dit rien. */
create or replace function potes.moment(d jsonb, pose timestamptz, fixe timestamptz, relie timestamptz) returns text language sql stable as $$
  select case
    when x.debut is not null then case
      when greatest(fixe, relie) < x.debut then 'avant'
      when fixe < x.debut then 'relie'
      when pose < x.debut then 'modifie'
      when x.note >= x.debut then 'apres' end
    when x.n = 1 and x.jour ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then case
      when x.jour > potes.jour_paris(greatest(fixe, relie)) then 'avant'
      when x.jour > potes.jour_paris(fixe) then 'relie'
      when x.jour > potes.jour_paris(pose) then 'modifie'
      when x.jour < potes.jour_paris(x.note) then 'apres' end
    end
  from (select count(*) as n, d ->> 'eventDate' as jour, potes.instant(d ->> 'createdAt') as note,
               case when bool_and(l.debut is not null) then min(l.debut) end as debut
          from (select coalesce(potes.heure(e.s -> 'mu' -> 'start'), potes.heure(e.s -> 'ev' -> 'start')) as debut
                  from jsonb_array_elements(potes.lignes_de(d)) as e(s)) l) x
$$;

-- Le contenu d'un pari change : on note l'heure. Jamais à l'ajout d'un pari
-- (rien à noter), et une erreur ici n'empêche JAMAIS d'enregistrer un pari.
create or replace function potes.suivre_choix() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if potes.essentiel(old.data) is not distinct from potes.essentiel(new.data) then return null; end if;
  if potes.relie(old.data, new.data) then
    insert into potes.choix as c (user_id, pari_id, fixe_le, relie_le) values (new.user_id, new.id, new.created_at, now())
    on conflict (user_id, pari_id) do update set relie_le = excluded.relie_le;
  else
    insert into potes.choix as c (user_id, pari_id, fixe_le) values (new.user_id, new.id, now())
    on conflict (user_id, pari_id) do update set fixe_le = excluded.fixe_le;
  end if;
  return null;
exception when others then
  return null;
end $$;

do $$ begin
  if not exists (select 1 from pg_trigger t where t.tgname = 'potes_choix' and t.tgrelid = 'public.bankroll_bets'::regclass) then
    -- Première installation : les changements d'avant n'ont pas été notés. Le
    -- contenu d'un pari déjà réécrit date au plus tard de sa dernière écriture.
    insert into potes.choix (user_id, pari_id, fixe_le)
      select b.user_id, b.id, b.updated_at from public.bankroll_bets b where b.updated_at > b.created_at
      on conflict do nothing;
    create trigger potes_choix after update of data on public.bankroll_bets
      for each row when (old.data is distinct from new.data) execute function potes.suivre_choix();
  end if;
end $$;

-- Un groupe sans personne disparaît ; sans créateur, le plus ancien le devient.
create or replace function potes.apres_depart() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from potes.membres m where m.groupe = old.groupe) then
    delete from potes.groupes g where g.id = old.groupe;
  elsif not exists (select 1 from potes.membres m where m.groupe = old.groupe and m.chef) then
    update potes.membres m set chef = true where m.groupe = old.groupe and m.user_id =
      (select x.user_id from potes.membres x where x.groupe = old.groupe order by x.rejoint_le, x.user_id limit 1);
  end if;
  return null;
end $$;
drop trigger if exists potes_depart on potes.membres;
create trigger potes_depart after delete on potes.membres for each row execute function potes.apres_depart();

-- ── 4. Lectures ─────────────────────────────────────────────────────────────

/* Le groupe demandé, si la personne en est membre (sinon : « introuvable », sans dire s'il existe). */
create or replace function potes.mon_groupe(moi uuid, p jsonb) returns uuid language plpgsql stable as $$
declare g uuid := potes.uuid_de(p ->> 'groupe');
begin
  if g is null or not exists (select 1 from potes.membres m where m.groupe = g and m.user_id = moi) then
    raise exception 'groupe_introuvable';
  end if;
  return g;
end $$;

/* Un commentaire que je peux lire : pas masqué (sauf le mien), pas d'une personne bloquée, pas signalé par moi. */
create or replace function potes.lisible(moi uuid, c potes.commentaires) returns boolean language sql stable as $$
  select (c.masque_le is null or c.user_id = moi) and not potes.bloques(moi, c.user_id)
    and not exists (select 1 from potes.signalements s where s.commentaire = c.id and s.par = moi)
$$;

/* Les paris visibles du groupe, le plus récent (ajouté ou réglé) d'abord.
   qui : ceux d'une personne ; un : ce pari-là ; avant : page suivante.
   Montrés : les paris encore en cours, et ceux ajoutés ou réglés depuis
   l'arrivée de la personne dans le groupe ; 30 jours au plus. */
create or replace function potes.cartes(moi uuid, g uuid, qui uuid, un text, avant_le timestamptz, avant_cle text, combien int)
returns jsonb language sql stable as $$
  with gens as materialized (
    select m.user_id as u, m.rejoint_le, potes.unite(m.user_id) as unite,
           potes.montre(pr.montre, 'unites') as unites, potes.montre(pr.montre, 'book') as book, potes.montre(pr.montre, 'euros') as euros,
           coalesce((select potes.court(s.data ->> 'currency', 3) from public.bankroll_settings s where s.user_id = m.user_id), 'EUR') as cur
      from potes.membres m join potes.profils pr on pr.user_id = m.user_id
     where m.groupe = g and m.partage and pr.exclu_le is null and not potes.bloques(moi, m.user_id)
  ), brut as materialized (
    select x.*, b.id, b.data as d, b.created_at as pose, b.data ->> 'copie' as copie,
           least(b.created_at, potes.instant(b.data ->> 'createdAt')) as note,
           case when potes.regle(b.data ->> 'status') then least(b.updated_at, potes.instant(b.data ->> 'settledAt')) end as regle_le
      from gens x join public.bankroll_bets b on b.user_id = x.u
     where b.updated_at > now() - interval '30 days'
       and coalesce(b.data ->> 'kind', '') <> 'mvt' and coalesce(b.data ->> 'source', '') <> 'import'
       and not potes.vrai(b.data -> 'prive')
  ), vus as materialized (
    select y.*, y.u || '/' || y.id as cle, greatest(y.note, y.regle_le) as le
      from brut y where y.regle_le is null or greatest(y.note, y.regle_le) >= y.rejoint_le
  ), page as (
    -- « Je l'ai aussi » : la copie (o trouvé) se lit sur le pari d'origine, pas en double.
    select v.* from vus v left join vus o on qui is null and o.cle = v.copie and o.u <> v.u
     where o.cle is null and (qui is null or v.u = qui) and (un is null or v.id = un)
       and (avant_le is null or (v.le, v.cle) < (avant_le, avant_cle))
     order by v.le desc, v.cle desc limit combien
  )
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'u', c.u, 'id', c.id, 'le', c.le, 'note', c.note, 'regle', c.regle_le,
      'st', case when potes.regle(c.d ->> 'status') then c.d ->> 'status' else 'pending' end,
      'sel', potes.lignes(c.d, c.unites),
      'sport', potes.court(c.d ->> 'sport', 40), 'comp', potes.court(c.d ->> 'competition', 80), 'jour', potes.court(c.d ->> 'eventDate', 10),
      'cote', case when c.unites then round(coalesce(nullif(potes.num(c.d -> 'settledOdds'), 0), potes.num(c.d -> 'totalOdds')), 3) end,
      'mise', case when c.unites and c.unite > 0 then round(greatest(coalesce(potes.num(c.d -> 'stake'), 0), 0) / c.unite, 2) end,
      'gain', case when c.unites and c.unite > 0 and c.regle_le is not null then round(potes.gain(c.d) / c.unite, 2) end,
      'eur', case when c.euros then jsonb_strip_nulls(jsonb_build_object('mise', round(greatest(coalesce(potes.num(c.d -> 'stake'), 0), 0), 2),
        'gain', case when c.regle_le is not null then round(potes.gain(c.d), 2) end, 'cur', c.cur)) end,
      'book', case when c.book then potes.court(c.d ->> 'bookmaker', 40) end,
      'copie', potes.court(c.copie, 110),
      'live', case when potes.vrai(c.d -> 'isLive') then true end, 'fb', case when potes.vrai(c.d -> 'isFreebet') then true end,
      'quand', (select potes.moment(c.d, c.pose, coalesce(max(k.fixe_le), c.pose), max(k.relie_le)) from potes.choix k where k.user_id = c.u and k.pari_id = c.id),
      'avec', (select jsonb_agg(distinct v.u) from vus v where v.copie = c.cle and v.u <> c.u),
      're', (select jsonb_agg(jsonb_build_object('s', r.signe, 'n', r.n, 'moi', r.a_moi) order by r.premier)
               from (select x.signe, count(*) as n, bool_or(x.user_id = moi) as a_moi, min(x.cree_le) as premier from potes.reactions x
                      where x.groupe = g and x.pari_user = c.u and x.pari_id = c.id and not potes.bloques(moi, x.user_id) group by x.signe) r),
      'nc', (select count(*) from potes.commentaires x where x.groupe = g and x.pari_user = c.u and x.pari_id = c.id and potes.lisible(moi, x)),
      'der', (select jsonb_build_object('u', x.user_id, 't', x.texte, 'le', x.cree_le) from potes.commentaires x
               where x.groupe = g and x.pari_user = c.u and x.pari_id = c.id and potes.lisible(moi, x) order by x.id desc limit 1)
    )) order by c.le desc, c.cle desc), '[]'::jsonb)
    from page c
$$;

/* Le groupe et ses membres. Une personne bloquée, ou qui m'a bloqué, reste listée (invisible : rien d'autre d'elle ne sort). */
create or replace function potes.fiche(moi uuid, g uuid) returns jsonb language sql stable as $$
  select jsonb_build_object('id', x.id, 'nom', x.nom, 'ouvert', x.ouvert, 'code', case when x.ouvert then x.code end,
      'chef', (select m.chef from potes.membres m where m.groupe = g and m.user_id = moi),
      'membres', (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('u', m.user_id, 'pseudo', pr.pseudo, 'couleur', pr.couleur, 'depuis', m.rejoint_le,
            'chef', case when m.chef then true end, 'lecteur', case when not m.partage then true end,
            'bloque', case when exists (select 1 from potes.blocages b where b.user_id = moi and b.cible = m.user_id) then true end,
            'invisible', case when potes.bloques(moi, m.user_id) then true end)) order by m.rejoint_le, m.user_id)
          from potes.membres m join potes.profils pr on pr.user_id = m.user_id where m.groupe = g))
    from potes.groupes x where x.id = g
$$;

/* Nouveautés d'un groupe depuis ma dernière visite : paris, commentaires, et ceux qui me répondent. */
create or replace function potes.neufs(moi uuid, g uuid, depuis timestamptz) returns jsonb language sql stable as $$
  select jsonb_build_object(
    'com', (select count(*) from potes.commentaires c where c.groupe = g and c.cree_le > depuis and c.user_id <> moi and potes.lisible(moi, c)),
    'moi', (select count(*) from potes.commentaires c where c.groupe = g and c.cree_le > depuis and c.user_id <> moi and potes.lisible(moi, c)
              and (c.pari_user = moi or exists (select 1 from potes.commentaires a where a.groupe = g and a.pari_user = c.pari_user and a.pari_id = c.pari_id and a.user_id = moi))),
    'paris', (select count(*) from potes.membres m join potes.profils pr on pr.user_id = m.user_id join public.bankroll_bets b on b.user_id = m.user_id
               where m.groupe = g and m.user_id <> moi and m.partage and pr.exclu_le is null and not potes.bloques(moi, m.user_id)
                 and b.updated_at > depuis and b.created_at > depuis and b.created_at >= m.rejoint_le and b.created_at > now() - interval '30 days'
                 and coalesce(b.data ->> 'kind', '') <> 'mvt' and coalesce(b.data ->> 'source', '') <> 'import' and not potes.vrai(b.data -> 'prive')))
$$;

create or replace function potes.g_etat(moi uuid) returns jsonb language sql stable as $$
  select jsonb_build_object('v', 1,
    'profil', (select jsonb_build_object('pseudo', pr.pseudo, 'couleur', pr.couleur, 'regles', pr.regles, 'exclu', pr.exclu_le is not null,
        'montre', jsonb_build_object('unites', potes.montre(pr.montre, 'unites'), 'stats', potes.montre(pr.montre, 'stats'),
          'book', potes.montre(pr.montre, 'book'), 'euros', potes.montre(pr.montre, 'euros')))
      from potes.profils pr where pr.user_id = moi),
    'groupes', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'nom', x.nom, 'chef', m.chef, 'partage', m.partage,
        'n', (select count(*) from potes.membres k where k.groupe = x.id), 'neufs', potes.neufs(moi, x.id, m.vu_le)) order by m.rejoint_le)
      from potes.membres m join potes.groupes x on x.id = m.groupe where m.user_id = moi), '[]'::jsonb),
    'bloques', coalesce((select jsonb_agg(jsonb_build_object('u', b.cible, 'pseudo', pr.pseudo, 'couleur', pr.couleur) order by b.cree_le)
      from potes.blocages b join potes.profils pr on pr.user_id = b.cible where b.user_id = moi), '[]'::jsonb),
    'unite', potes.unite(moi),
    'signalements', case when exists (select 1 from potes.moderateurs k where k.user_id = moi)
      then (select count(*) from potes.signalements s where s.traite_le is null) end)
$$;

/* Ce qu'on m'a répondu : commentaires récents sous mes paris, ou là où j'ai écrit. */
create or replace function potes.pour_moi(moi uuid, g uuid, depuis timestamptz) returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(jsonb_build_object('u', z.user_id, 't', z.texte, 'le', z.cree_le, 'pu', z.pari_user, 'id', z.pari_id, 'titre', z.titre) order by z.id desc), '[]'::jsonb)
    from (select y.* from (
            select distinct on (c.pari_user, c.pari_id) c.*, potes.titre(b.data) as titre
              from potes.commentaires c join public.bankroll_bets b on b.user_id = c.pari_user and b.id = c.pari_id
             where c.groupe = g and c.cree_le > depuis and c.user_id <> moi and potes.lisible(moi, c)
               and not potes.bloques(moi, c.pari_user) and not potes.vrai(b.data -> 'prive')
               and (c.pari_user = moi or exists (select 1 from potes.commentaires a where a.groupe = g and a.pari_user = c.pari_user and a.pari_id = c.pari_id and a.user_id = moi))
             order by c.pari_user, c.pari_id, c.id desc) y
           order by y.id desc limit 5) z
$$;

/* Résultats déjà donnés par les potes (10 derniers jours) : le site les compare à MES paris en attente. */
create or replace function potes.reponses(moi uuid, g uuid) returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(z.l || jsonb_build_object('u', z.u, 'jour', z.jour, 'result', z.res)), '[]'::jsonb)
    from (select m.user_id as u, potes.court(b.data ->> 'eventDate', 10) as jour, potes.ligne(e.s, false) as l, k.res
            from potes.membres m join potes.profils pr on pr.user_id = m.user_id
            join public.bankroll_bets b on b.user_id = m.user_id
            cross join lateral jsonb_array_elements(potes.lignes_de(b.data)) as e(s)
            cross join lateral (select case when jsonb_array_length(potes.lignes_de(b.data)) = 1 then b.data ->> 'status' else e.s ->> 'result' end as res) k
           where m.groupe = g and m.user_id <> moi and m.partage and pr.exclu_le is null and not potes.bloques(moi, m.user_id)
             and b.updated_at > now() - interval '10 days' and coalesce(b.data ->> 'kind', '') <> 'mvt' and coalesce(b.data ->> 'source', '') <> 'import'
             and not potes.vrai(b.data -> 'prive')
             and (b.created_at >= m.rejoint_le or potes.instant(b.data ->> 'settledAt') >= m.rejoint_le)
             and k.res in ('won', 'lost', 'void', 'halfwon', 'halflost')
           order by b.updated_at desc limit 120) z
$$;

create or replace function potes.g_fil(moi uuid, p jsonb) returns jsonb language plpgsql as $$
declare g uuid := potes.mon_groupe(moi, p); vu timestamptz; r jsonb;
begin
  if jsonb_typeof(p -> 'avant') = 'object' then
    return jsonb_build_object('fil', potes.cartes(moi, g, null, null, potes.instant(p -> 'avant' ->> 'le'), p -> 'avant' ->> 'cle', 15));
  end if;
  select m.vu_le into vu from potes.membres m where m.groupe = g and m.user_id = moi;
  r := jsonb_build_object('groupe', potes.fiche(moi, g), 'fil', potes.cartes(moi, g, null, null, null, null, 15), 'vu', vu,
    'pour_moi', potes.pour_moi(moi, g, least(vu, now() - interval '12 hours')));
  if potes.vrai(p -> 'attente') then r := r || jsonb_build_object('reponses', potes.reponses(moi, g)); end if;
  if potes.vrai(p -> 'lu') then update potes.membres m set vu_le = now() where m.groupe = g and m.user_id = moi; end if;
  return r;
end $$;

create or replace function potes.discussion(moi uuid, g uuid, qui uuid, un text) returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', z.id, 'u', z.user_id, 't', z.texte, 'le', z.cree_le,
      'masque', case when z.masque_le is not null then true end)) order by z.id), '[]'::jsonb)
    from (select x.* from potes.commentaires x where x.groupe = g and x.pari_user = qui and x.pari_id = un and potes.lisible(moi, x) order by x.id desc limit 100) z
$$;

/* Le pari demandé, s'il est visible dans ce groupe. */
create or replace function potes.la_carte(moi uuid, g uuid, p jsonb) returns jsonb language plpgsql stable as $$
declare qui uuid := potes.uuid_de(p ->> 'u'); c jsonb;
begin
  if qui is not null and p ->> 'id' is not null then c := potes.cartes(moi, g, qui, p ->> 'id', null, null, 1) -> 0; end if;
  if c is null then raise exception 'pari_introuvable'; end if;
  return c;
end $$;

create or replace function potes.g_commentaires(moi uuid, p jsonb) returns jsonb language plpgsql stable as $$
declare g uuid := potes.mon_groupe(moi, p);
begin
  return jsonb_build_object('carte', potes.la_carte(moi, g, p), 'com', potes.discussion(moi, g, potes.uuid_de(p ->> 'u'), p ->> 'id'));
end $$;

/* Les paris d'un mois, jour du match (comme le calendrier des gains du site), en unités.
   Tous comptent, même cachés ou importés : on ne trie pas ses résultats. */
create or replace function potes.paris_du(qui uuid[], du text, au text)
returns table (u uuid, jour text, st text, sport text, mise numeric, gain numeric, quand text) language sql stable as $$
  select b.user_id, x.jour, b.data ->> 'status', potes.court(b.data ->> 'sport', 40),
         potes.mise(b.data), potes.gain(b.data), coalesce(b.data ->> 'settledAt', '')
    from public.bankroll_bets b
    cross join lateral (select left(coalesce(nullif(b.data ->> 'eventDate', ''), b.data ->> 'settledAt', b.data ->> 'betDate', b.data ->> 'createdAt'), 10) as jour) x
   where b.user_id = any (qui) and b.updated_at > (du || 'T00:00:00Z')::timestamptz - interval '31 days'
     and coalesce(b.data ->> 'kind', '') <> 'mvt' and x.jour between du and au
$$;

create or replace function potes.mois_de(p jsonb, out du text, out au text) language sql stable as $$
  select to_char(d, 'YYYY-MM-DD'), to_char(d + interval '1 month' - interval '1 day', 'YYYY-MM-DD')
    from (select date_trunc('month', now() at time zone 'Europe/Paris') - case when p ->> 'mois' = 'avant' then interval '1 month' else interval '0' end as d) x
$$;

create or replace function potes.g_classement(moi uuid, p jsonb) returns jsonb language plpgsql stable as $$
declare g uuid := potes.mon_groupe(moi, p); du text; au text; gens uuid[]; auj text := potes.jour_paris(now()); sem text := potes.jour_paris(now() - interval '6 days');
begin
  select m.du, m.au into du, au from potes.mois_de(p) m;
  select array_agg(m.user_id) into gens from potes.membres m join potes.profils pr on pr.user_id = m.user_id
   where m.groupe = g and m.partage and pr.exclu_le is null and potes.montre(pr.montre, 'stats') and not potes.bloques(moi, m.user_id);
  return jsonb_build_object('mois', left(du, 7), 'lignes', coalesce((
      select jsonb_agg(jsonb_build_object('u', z.u, 'n', z.n, 'g', z.g, 'd', z.d, 'r', z.r, 'y', case when z.mise > 0 then round(z.gain / z.mise * 100, 2) end))
        from (select q.u, count(b.u) filter (where potes.regle(b.st)) as n, count(b.u) filter (where b.st in ('won', 'halfwon')) as g,
                     count(b.u) filter (where b.st in ('won', 'lost', 'halfwon', 'halflost')) as d, count(b.u) filter (where not potes.regle(b.st) and b.jour < auj) as r,
                     sum(b.mise) filter (where potes.regle(b.st)) as mise, sum(b.gain) filter (where potes.regle(b.st)) as gain
                from unnest(gens) as q(u) left join potes.paris_du(gens, du, au) b on b.u = q.u group by q.u) z), '[]'::jsonb),
    'semaine', (select jsonb_agg(jsonb_build_object('u', z.u, 'n', z.n, 'g', z.g, 'd', z.d, 'mise', round(z.mise / z.unite, 2), 'gain', round(z.gain / z.unite, 2)))
        from (select b.u, potes.unite(b.u) as unite, count(*) as n, count(*) filter (where b.st in ('won', 'halfwon')) as g,
                     count(*) filter (where b.st in ('won', 'lost', 'halfwon', 'halflost')) as d, sum(b.mise) as mise, sum(b.gain) as gain
                from potes.paris_du(gens, sem, auj) b where potes.regle(b.st) group by b.u) z where z.unite > 0));
end $$;

create or replace function potes.g_membre(moi uuid, p jsonb) returns jsonb language plpgsql stable as $$
declare g uuid := potes.mon_groupe(moi, p); qui uuid := potes.uuid_de(p ->> 'u'); du text; au text; auj text := potes.jour_paris(now()); m potes.membres; pr potes.profils; r jsonb; un numeric;
begin
  select * into m from potes.membres x where x.groupe = g and x.user_id = qui;
  select * into pr from potes.profils x where x.user_id = qui;
  if m.user_id is null or pr.exclu_le is not null or (qui <> moi and potes.bloques(moi, qui)) then raise exception 'pote_introuvable'; end if;
  select k.du, k.au into du, au from potes.mois_de(p) k;
  r := jsonb_build_object('u', qui, 'pseudo', pr.pseudo, 'couleur', pr.couleur, 'chef', m.chef, 'depuis', m.rejoint_le, 'partage', m.partage,
    'unites', potes.montre(pr.montre, 'unites'), 'stats', potes.montre(pr.montre, 'stats'), 'book', potes.montre(pr.montre, 'book'), 'euros', potes.montre(pr.montre, 'euros'),
    'mois', left(du, 7), 'fil', potes.cartes(moi, g, qui, null, null, null, 10));
  if m.partage and potes.montre(pr.montre, 'stats') then
    un := potes.unite(qui);
    r := r || (select jsonb_build_object('n', count(*) filter (where potes.regle(b.st)), 'g', count(*) filter (where b.st in ('won', 'halfwon')),
          'd', count(*) filter (where b.st in ('won', 'lost', 'halfwon', 'halflost')), 'r', count(*) filter (where not potes.regle(b.st) and b.jour < auj),
          'y', case when sum(b.mise) filter (where potes.regle(b.st)) > 0 then round(sum(b.gain) filter (where potes.regle(b.st)) / sum(b.mise) filter (where potes.regle(b.st)) * 100, 2) end)
        from potes.paris_du(array[qui], du, au) b)
      || jsonb_build_object('sports', coalesce((select jsonb_agg(jsonb_build_object('s', z.sport, 'n', z.n) order by z.n desc, z.sport)
            from (select b.sport, count(*) as n from potes.paris_du(array[qui], du, au) b where b.sport is not null group by b.sport order by count(*) desc limit 4) z), '[]'::jsonb),
        'courbe', case when un > 0 and potes.montre(pr.montre, 'unites') then coalesce((select jsonb_agg(round(z.c / un, 2) order by z.i)
            from (select row_number() over w as i, sum(b.gain) over w as c from potes.paris_du(array[qui], du, au) b where potes.regle(b.st)
                  window w as (order by b.jour, b.quand rows unbounded preceding)) z), '[]'::jsonb) end);
  end if;
  return r;
end $$;

/* Lien d'invitation, ouvert aussi sans compte : le nom du groupe, combien ils sont, et qui l'a créé. */
create or replace function potes.g_invitation(moi uuid, p jsonb) returns jsonb language plpgsql stable as $$
declare x potes.groupes;
begin
  select * into x from potes.groupes k where k.code = lower(p ->> 'code') and k.ouvert;
  if x.id is null then raise exception 'lien_invalide'; end if;
  return jsonb_build_object('nom', x.nom, 'n', (select count(*) from potes.membres m where m.groupe = x.id),
    'de', (select pr.pseudo from potes.membres m join potes.profils pr on pr.user_id = m.user_id where m.groupe = x.id and m.chef limit 1),
    'membre', case when exists (select 1 from potes.membres m where m.groupe = x.id and m.user_id = moi) then x.id end);
end $$;

-- ── 5. Gestes ───────────────────────────────────────────────────────────────

create or replace function potes.g_profil(moi uuid, p jsonb) returns jsonb language plpgsql as $$
declare nom text := potes.court(p ->> 'pseudo', 40); pr potes.profils; m jsonb; k text;
begin
  select * into pr from potes.profils x where x.user_id = moi;
  if pr.user_id is null and not potes.vrai(p -> 'majeur') then raise exception 'age_requis'; end if;
  if coalesce(p ->> 'regles', pr.regles, '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'regles_requises'; end if;
  nom := coalesce(nom, pr.pseudo);
  if not potes.nom_ok(nom, 2, 20) or potes.plat(nom) in ('toi', 'moi', 'admin', 'administrateur', 'moderateur', 'moderation', 'matchup', 'matchuptennis', 'bankroll', 'bankrollmanager', 'support') then
    raise exception 'pseudo_invalide';
  end if;
  if exists (select 1 from potes.membres a join potes.membres b on b.groupe = a.groupe and b.user_id <> a.user_id
              join potes.profils q on q.user_id = b.user_id where a.user_id = moi and potes.plat(q.pseudo) = potes.plat(nom)) then
    raise exception 'pseudo_pris';
  end if;
  -- Seulement les réglages connus, seulement oui ou non.
  m := coalesce(pr.montre, '{}'::jsonb);
  foreach k in array array['unites', 'stats', 'book', 'euros'] loop
    if jsonb_typeof(p -> 'montre' -> k) = 'boolean' then m := m || jsonb_build_object(k, p -> 'montre' -> k); end if;
  end loop;
  insert into potes.profils (user_id, pseudo, couleur, montre, regles)
    values (moi, nom, coalesce(case when potes.num(p -> 'couleur') between 0 and 7 then trunc(potes.num(p -> 'couleur'))::int end, pr.couleur, abs(hashtext(moi::text) % 8)),
            m, coalesce(p ->> 'regles', pr.regles))
  on conflict (user_id) do update set pseudo = excluded.pseudo, couleur = excluded.couleur, montre = excluded.montre, regles = excluded.regles, maj_le = now();
  return potes.g_etat(moi);
end $$;

/* Lettres et chiffres au hasard (48 bits) : un lien ne se devine pas. */
create or replace function potes.nouveau_code() returns text language sql volatile as $$
  select left(replace(gen_random_uuid()::text, '-', ''), 12)
$$;

create or replace function potes.g_creer(moi uuid, p jsonb) returns jsonb language plpgsql as $$
declare titre text := potes.court(p ->> 'nom', 60); g uuid;
begin
  if not potes.nom_ok(titre, 2, 30) then raise exception 'nom_invalide'; end if;
  perform potes.frein(moi, 'creer', 5, interval '1 day');
  if (select count(*) from potes.membres m where m.user_id = moi) >= 10 then raise exception 'trop_de_groupes'; end if;
  insert into potes.groupes (nom, code) values (titre, potes.nouveau_code()) returning id into g;
  insert into potes.membres (groupe, user_id, chef) values (g, moi, true);
  return potes.g_etat(moi) || jsonb_build_object('groupe', g);
end $$;

create or replace function potes.g_rejoindre(moi uuid, p jsonb) returns jsonb language plpgsql as $$
declare x potes.groupes;
begin
  perform potes.frein(moi, 'rejoindre', 30, interval '1 day');
  select * into x from potes.groupes k where k.code = lower(p ->> 'code') and k.ouvert for update;
  if x.id is null then raise exception 'lien_invalide'; end if;
  if not exists (select 1 from potes.membres m where m.groupe = x.id and m.user_id = moi) then
    if (select count(*) from potes.membres m where m.groupe = x.id) >= 30 then raise exception 'groupe_plein'; end if;
    if (select count(*) from potes.membres m where m.user_id = moi) >= 10 then raise exception 'trop_de_groupes'; end if;
    if exists (select 1 from potes.membres m join potes.profils q on q.user_id = m.user_id, potes.profils a
                where a.user_id = moi and m.groupe = x.id and potes.plat(q.pseudo) = potes.plat(a.pseudo)) then
      raise exception 'pseudo_pris';
    end if;
    insert into potes.membres (groupe, user_id) values (x.id, moi);
  end if;
  return potes.g_etat(moi) || jsonb_build_object('groupe', x.id);
end $$;

create or replace function potes.g_quitter(moi uuid, p jsonb) returns jsonb language plpgsql as $$
declare g uuid := potes.mon_groupe(moi, p);
begin
  delete from potes.membres m where m.groupe = g and m.user_id = moi;
  return potes.g_etat(moi);
end $$;

/* Réglages du groupe, réservés à son créateur. */
create or replace function potes.g_groupe(moi uuid, p jsonb) returns jsonb language plpgsql as $$
declare g uuid := potes.mon_groupe(moi, p); qui uuid := potes.uuid_de(p ->> 'u'); titre text := potes.court(p ->> 'nom', 60);
begin
  if not exists (select 1 from potes.membres m where m.groupe = g and m.user_id = moi and m.chef) then raise exception 'reserve_createur'; end if;
  case p ->> 'op'
    when 'nom' then
      if not potes.nom_ok(titre, 2, 30) then raise exception 'nom_invalide'; end if;
      update potes.groupes x set nom = titre where x.id = g;
    when 'lien' then update potes.groupes x set code = potes.nouveau_code(), ouvert = true where x.id = g;
    when 'ouvert' then update potes.groupes x set ouvert = potes.vrai(p -> 'on') where x.id = g;
    when 'retirer' then
      if qui is null or qui = moi then raise exception 'pote_introuvable'; end if;
      delete from potes.membres m where m.groupe = g and m.user_id = qui;
      -- L'ancien lien ne marche plus : la personne retirée ne revient pas toute seule.
      update potes.groupes x set code = potes.nouveau_code() where x.id = g;
    when 'supprimer' then
      delete from potes.groupes x where x.id = g;
      return potes.g_etat(moi);
    else raise exception 'geste_inconnu';
  end case;
  return potes.g_etat(moi) || jsonb_build_object('fiche', potes.fiche(moi, g));
end $$;

create or replace function potes.g_partage(moi uuid, p jsonb) returns jsonb language plpgsql as $$
declare g uuid := potes.mon_groupe(moi, p);
begin
  update potes.membres m set partage = potes.vrai(p -> 'on') where m.groupe = g and m.user_id = moi;
  return potes.g_etat(moi);
end $$;

create or replace function potes.g_reagir(moi uuid, p jsonb) returns jsonb language plpgsql as $$
declare g uuid := potes.mon_groupe(moi, p); qui uuid := potes.uuid_de(p ->> 'u');
begin
  if coalesce(p ->> 's', '') not in ('feu', 'bravo', 'rire', 'dur', 'oeil') then raise exception 'geste_inconnu'; end if;
  if potes.vrai(p -> 'on') then
    perform potes.frein(moi, 'reagir', 60, interval '1 minute');
    perform potes.la_carte(moi, g, p);
    insert into potes.reactions (groupe, pari_user, pari_id, user_id, signe) values (g, qui, p ->> 'id', moi, p ->> 's') on conflict do nothing;
  else
    delete from potes.reactions r where r.groupe = g and r.pari_user = qui and r.pari_id = p ->> 'id' and r.user_id = moi and r.signe = p ->> 's';
  end if;
  return jsonb_build_object('carte', potes.la_carte(moi, g, p));
end $$;

create or replace function potes.g_commenter(moi uuid, p jsonb) returns jsonb language plpgsql as $$
declare g uuid := potes.mon_groupe(moi, p); qui uuid := potes.uuid_de(p ->> 'u'); mot text := potes.court(p ->> 't', 400);
begin
  if mot is null or char_length(mot) > 280 then raise exception 'texte_invalide'; end if;
  if potes.lien(mot) then raise exception 'lien_interdit'; end if;
  perform potes.la_carte(moi, g, p);
  perform potes.verrou(moi);
  -- Le même mot deux fois de suite (réseau qui hoquette, double geste) : une seule fois.
  if not exists (select 1 from potes.commentaires c where c.groupe = g and c.pari_user = qui and c.pari_id = p ->> 'id' and c.user_id = moi
                  and c.texte = mot and c.cree_le > now() - interval '1 minute') then
    perform potes.frein(moi, 'commenter', 12, interval '1 minute');
    perform potes.frein(moi, 'commenter_jour', 300, interval '1 day');
    insert into potes.commentaires (groupe, pari_user, pari_id, user_id, texte) values (g, qui, p ->> 'id', moi, mot);
  end if;
  return potes.g_commentaires(moi, p);
end $$;

/* Effacer : l'auteur du commentaire, la personne du pari, ou le créateur du groupe. */
create or replace function potes.g_effacer(moi uuid, p jsonb) returns jsonb language plpgsql as $$
declare c potes.commentaires;
begin
  select * into c from potes.commentaires x where x.id = potes.num(p -> 'com')::bigint;
  if c.id is null or not exists (select 1 from potes.membres m where m.groupe = c.groupe and m.user_id = moi
      and (m.chef or c.user_id = moi or c.pari_user = moi)) then
    raise exception 'commentaire_introuvable';
  end if;
  delete from potes.commentaires x where x.id = c.id;
  return jsonb_build_object('com', potes.discussion(moi, c.groupe, c.pari_user, c.pari_id));
end $$;

create or replace function potes.g_signaler(moi uuid, p jsonb) returns jsonb language plpgsql as $$
declare c potes.commentaires; qui uuid := potes.uuid_de(p ->> 'u'); g uuid; raison text := coalesce(potes.court(p ->> 'motif', 120), 'autre');
begin
  perform potes.frein(moi, 'signaler', 20, interval '1 day');
  if potes.num(p -> 'com') is not null then
    select * into c from potes.commentaires x where x.id = potes.num(p -> 'com')::bigint;
    if c.id is null or c.user_id = moi or not exists (select 1 from potes.membres m where m.groupe = c.groupe and m.user_id = moi) then
      raise exception 'commentaire_introuvable';
    end if;
    insert into potes.signalements (type, commentaire, auteur, pseudo, groupe, groupe_nom, texte, motif, par)
      select 'commentaire', c.id, c.user_id, pr.pseudo, x.id, x.nom, c.texte, raison, moi
        from potes.profils pr, potes.groupes x where pr.user_id = c.user_id and x.id = c.groupe
      on conflict do nothing;
    if (select count(distinct s.par) from potes.signalements s where s.commentaire = c.id) >= 2
       or exists (select 1 from potes.membres m where m.groupe = c.groupe and m.user_id = moi and m.chef) then
      update potes.commentaires x set masque_le = coalesce(x.masque_le, now()) where x.id = c.id;
    end if;
  else
    g := potes.mon_groupe(moi, p);
    if qui = moi or not exists (select 1 from potes.membres m where m.groupe = g and m.user_id = qui) then raise exception 'pote_introuvable'; end if;
    insert into potes.signalements (type, auteur, pseudo, groupe, groupe_nom, texte, motif, par)
      select 'personne', qui, pr.pseudo, x.id, x.nom, potes.court(p ->> 't', 280), raison, moi
        from potes.profils pr, potes.groupes x where pr.user_id = qui and x.id = g;
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function potes.g_bloquer(moi uuid, p jsonb) returns jsonb language plpgsql as $$
declare qui uuid := potes.uuid_de(p ->> 'u');
begin
  if not potes.vrai(p -> 'on') then
    delete from potes.blocages b where b.user_id = moi and b.cible = qui;
  else
    if qui is null or qui = moi or not exists (select 1 from potes.membres a join potes.membres b on b.groupe = a.groupe where a.user_id = moi and b.user_id = qui) then
      raise exception 'pote_introuvable';
    end if;
    insert into potes.blocages (user_id, cible) values (moi, qui) on conflict do nothing;
  end if;
  return potes.g_etat(moi);
end $$;

/* Tout effacer du mode potes (profil, groupes où l'on est seul, commentaires, réactions). Les paris ne bougent pas. */
create or replace function potes.g_supprimer(moi uuid) returns jsonb language plpgsql as $$
begin
  delete from potes.profils x where x.user_id = moi;
  return potes.g_etat(moi);
end $$;

/* Modération : voir les signalements, trancher (laisser, supprimer le commentaire, couper l'accès de la personne). */
create or replace function potes.g_moderation(moi uuid, p jsonb) returns jsonb language plpgsql as $$
declare s potes.signalements;
begin
  if not exists (select 1 from potes.moderateurs k where k.user_id = moi) then raise exception 'reserve_moderateur'; end if;
  if potes.num(p -> 'id') is not null then
    select * into s from potes.signalements x where x.id = potes.num(p -> 'id')::bigint;
    if s.id is null or coalesce(p ->> 'decision', '') not in ('laisser', 'supprimer', 'exclure') then raise exception 'geste_inconnu'; end if;
    update potes.signalements x set traite_le = now(), decision = p ->> 'decision'
     where x.traite_le is null and (x.id = s.id or (s.commentaire is not null and x.commentaire = s.commentaire) or (p ->> 'decision' = 'exclure' and x.auteur = s.auteur));
    if p ->> 'decision' = 'laisser' then update potes.commentaires c set masque_le = null where c.id = s.commentaire;
    elsif p ->> 'decision' = 'supprimer' then delete from potes.commentaires c where c.id = s.commentaire;
    else
      update potes.profils x set exclu_le = now() where x.user_id = s.auteur;
      delete from potes.membres m where m.user_id = s.auteur;
    end if;
  end if;
  return jsonb_build_object('signalements', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', z.id, 'type', z.type, 'pseudo', z.pseudo, 'groupe', z.groupe_nom,
      't', z.texte, 'motif', z.motif, 'le', z.cree_le, 'encore', case when z.type = 'commentaire' then z.commentaire is not null end)) order by z.id)
    from (select * from potes.signalements x where x.traite_le is null order by x.id limit 50) z), '[]'::jsonb));
end $$;

/* À lancer dans le SQL Editor seulement : select potes.nommer_moderateur('adresse@du-compte'); */
create or replace function potes.nommer_moderateur(adresse text) returns text language plpgsql as $$
declare qui uuid;
begin
  select u.id into qui from auth.users u where lower(u.email) = lower(btrim(adresse));
  if qui is null then return 'Aucun compte avec cette adresse : crée-le d''abord sur le site.'; end if;
  insert into potes.moderateurs (user_id) values (qui) on conflict do nothing;
  return 'C''est fait : ce compte voit les signalements dans l''onglet Potes.';
end $$;

-- ── 6. La porte ─────────────────────────────────────────────────────────────

create or replace function potes.porte(geste text, p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  moi uuid := auth.uid();
  q jsonb := case when jsonb_typeof(p) = 'object' then p else '{}'::jsonb end;
  pr potes.profils;
begin
  if geste = 'ouvert' then return '{}'::jsonb; end if;      -- « la base est là » : demandé avant de proposer un compte
  if geste = 'invitation' then return potes.g_invitation(moi, q); end if;
  if moi is null then raise exception 'connexion'; end if;
  if geste = 'etat' then return potes.g_etat(moi); end if;
  select * into pr from potes.profils x where x.user_id = moi;
  if pr.exclu_le is not null then raise exception 'exclu'; end if;
  if geste = 'profil' then return potes.g_profil(moi, q); end if;
  if geste = 'moderation' then return potes.g_moderation(moi, q); end if;
  if pr.user_id is null then raise exception 'profil_requis'; end if;
  case geste
    when 'creer'        then return potes.g_creer(moi, q);
    when 'rejoindre'    then return potes.g_rejoindre(moi, q);
    when 'quitter'      then return potes.g_quitter(moi, q);
    when 'groupe'       then return potes.g_groupe(moi, q);
    when 'partage'      then return potes.g_partage(moi, q);
    when 'fil'          then return potes.g_fil(moi, q);
    when 'classement'   then return potes.g_classement(moi, q);
    when 'membre'       then return potes.g_membre(moi, q);
    when 'commentaires' then return potes.g_commentaires(moi, q);
    when 'commenter'    then return potes.g_commenter(moi, q);
    when 'effacer'      then return potes.g_effacer(moi, q);
    when 'reagir'       then return potes.g_reagir(moi, q);
    when 'signaler'     then return potes.g_signaler(moi, q);
    when 'bloquer'      then return potes.g_bloquer(moi, q);
    when 'supprimer'    then return potes.g_supprimer(moi);
    else raise exception 'geste_inconnu';
  end case;
end $$;

create or replace function public.potes(geste text, p jsonb default '{}'::jsonb) returns jsonb
language sql volatile security invoker set search_path = '' as $$ select potes.porte(geste, p) $$;

-- ── 7. Droits ───────────────────────────────────────────────────────────────
-- Les tables : personne depuis l'API (schéma non exposé, aucun droit, RLS sans
-- policy). Les fonctions : la porte, et rien d'autre.
do $$ declare t text; begin
  for t in select c.relname from pg_class c where c.relnamespace = 'potes'::regnamespace and c.relkind = 'r' loop
    execute format('alter table potes.%I enable row level security', t);
  end loop;
end $$;
revoke all on all tables    in schema potes from public, anon, authenticated;
revoke all on all sequences in schema potes from public, anon, authenticated;
revoke all on all functions in schema potes from public, anon, authenticated;
grant usage on schema potes to anon, authenticated, service_role;
grant all on all tables    in schema potes to service_role;
grant all on all sequences in schema potes to service_role;
grant execute on function potes.porte(text, jsonb) to anon, authenticated;
revoke all on function public.potes(text, jsonb) from public;
grant execute on function public.potes(text, jsonb) to anon, authenticated;

-- L'API relit la liste des fonctions tout de suite.
notify pgrst, 'reload schema';

-- ── 8. Contrôle : « true » partout ──────────────────────────────────────────
select 'les 10 tables sont là' as controle,
       (select count(*) = 10 from pg_class c where c.relnamespace = 'potes'::regnamespace and c.relkind = 'r') as ok
union all
select 'aucune table lisible depuis un navigateur',
       not exists (select 1 from pg_class c where c.relnamespace = 'potes'::regnamespace and c.relkind = 'r'
         and (has_table_privilege('anon', c.oid, 'select') or has_table_privilege('authenticated', c.oid, 'select')))
union all
select 'une seule porte ouverte',
       (select count(*) = 1 from pg_proc f where f.pronamespace = 'potes'::regnamespace and has_function_privilege('authenticated', f.oid, 'execute'))
union all
select 'le site peut appeler la porte', has_function_privilege('authenticated', 'public.potes(text, jsonb)', 'execute')
union all
select 'rien de « security definer » dans public',
       not exists (select 1 from pg_proc f where f.pronamespace = 'public'::regnamespace and f.proname = 'potes' and f.prosecdef);
