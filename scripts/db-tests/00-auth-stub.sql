-- Bootstrap a minimal Supabase-compatible auth layer on plain Postgres so the
-- migrations and SECURITY DEFINER RPCs behave the same as on the hosted project.
-- Must run BEFORE the migration files.

create schema if not exists auth;

create table if not exists auth.users (
  id uuid primary key,
  email text,
  raw_user_meta_data jsonb default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Mirrors supabase/auth's auth.uid(): reads the user id from the JWT claim that
-- the API gateway injects as a session GUC.
create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;

-- The Supabase roles RLS policies reference. Fresh container, so safe to create.
create role authenticated nologin;
create role anon nologin;

grant usage on schema public to anon, authenticated;
grant usage on schema auth to anon, authenticated;

-- Supabase preinstalls pgcrypto in the `extensions` schema (see the supabase
-- postgres image: `CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA
-- extensions;`). Mirror that here so migrations that call extension functions
-- under `set search_path = ''` behave the same as on the hosted project.
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
