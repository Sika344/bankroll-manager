-- Le strict nécessaire de Supabase, et les deux tables des paris de MatchUp
-- (sql/bankroll.sql), pour essayer sql/potes.sql hors ligne (tests/base.js).
-- « proprio » joue le rôle « postgres » de Supabase : propriétaire, pas superutilisateur.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create role proprio nologin createrole bypassrls;
grant anon, authenticated, service_role to proprio;

create schema auth;
create table auth.users (id uuid primary key default gen_random_uuid(), email text unique);
create function auth.uid() returns uuid language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''), (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))::uuid
$$;
grant usage on schema auth to anon, authenticated, service_role, proprio;
grant execute on function auth.uid() to anon, authenticated, service_role, proprio;
grant select, references on auth.users to proprio;

-- Droits par défaut de Supabase : tout ce qui naît dans « public » est ouvert à la clé publique.
grant all on schema public to proprio;
do $d$ begin execute format('grant create on database %I to proprio', current_database()); end $d$;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges for role proprio in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges for role proprio in schema public grant all on functions to anon, authenticated, service_role;

set role proprio;
create table public.bankroll_bets (
  user_id    uuid        not null references auth.users(id) on delete cascade,
  id         text        not null check (char_length(id) between 6 and 64),
  data       jsonb       not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
create table public.bankroll_settings (
  user_id    uuid        primary key references auth.users(id) on delete cascade,
  data       jsonb       not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.bankroll_bets     enable row level security;
alter table public.bankroll_settings enable row level security;
grant all privileges on table public.bankroll_bets     to service_role;
grant all privileges on table public.bankroll_settings to service_role;
revoke all on table public.bankroll_bets     from anon, authenticated;
revoke all on table public.bankroll_settings from anon, authenticated;
reset role;
