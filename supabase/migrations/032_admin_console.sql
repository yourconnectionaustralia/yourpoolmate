-- File: supabase/migrations/032_admin_console.sql
-- Your Pool Mate — back office for the Mac admin app (Dec 2026).
--
-- The Mac app (mac-admin/) never talks to these tables directly. Every call
-- goes through the admin-console edge function, which checks a paired-device
-- key (hashed here) belonging to an admin, then uses the service role.
--
-- So every table below has RLS ON and NO policies, and anon/authenticated
-- lose all grants: only the service role (edge functions, dashboard) can
-- read or write them. Additive only; nothing existing changes.

-- ─── Who is an admin, and which Macs they paired ────────────────
create table if not exists public.admin_users (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  email      text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.admin_devices (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references public.admin_users(user_id) on delete cascade,
  name                text not null check (char_length(name) <= 120),
  key_hash            text not null unique check (key_hash ~ '^[0-9a-f]{64}$'),
  status              text not null default 'pending' check (status in ('pending', 'active', 'revoked')),
  confirm_token_hash  text,
  confirm_expires_at  timestamptz,
  created_at          timestamptz not null default now(),
  activated_at        timestamptz,
  last_used_at        timestamptz
);
create index if not exists admin_devices_user_id_idx on public.admin_devices (user_id);

-- ─── Feedback triage (covers feedback, feedback_rounds, suggestions) ─
create table if not exists public.admin_feedback_triage (
  source     text not null check (source in ('feedback', 'feedback_rounds', 'suggestions')),
  item_id    uuid not null,
  status     text not null default 'new' check (status in ('new', 'in_progress', 'done', 'wont_do')),
  note       text check (note is null or char_length(note) <= 2000),
  updated_at timestamptz not null default now(),
  primary key (source, item_id)
);

-- ─── Ideas and the Ideas chat ───────────────────────────────────
create table if not exists public.admin_ideas (
  id         uuid primary key default gen_random_uuid(),
  title      text not null check (char_length(title) between 1 and 200),
  body       text not null default '' check (char_length(body) <= 20000),
  status     text not null default 'new' check (status in ('new', 'exploring', 'planned', 'done', 'parked')),
  source     text not null default 'manual' check (source in ('manual', 'chat')),
  conversation_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.admin_chat_conversations (
  id         uuid primary key default gen_random_uuid(),
  title      text not null default 'New chat' check (char_length(title) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.admin_chat_messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.admin_chat_conversations(id) on delete cascade,
  role            text not null check (role in ('user', 'assistant')),
  content         text not null check (char_length(content) <= 100000),
  created_at      timestamptz not null default now()
);
create index if not exists admin_chat_messages_conv_idx on public.admin_chat_messages (conversation_id, created_at);

-- ─── EDM campaigns and marketing opt-outs ───────────────────────
create table if not exists public.admin_edm_campaigns (
  id          uuid primary key default gen_random_uuid(),
  prompt      text not null default '',
  subject     text not null default '',
  preheader   text not null default '',
  html        text not null default '',
  text_body   text not null default '',
  audience    text,
  status      text not null default 'draft' check (status in ('draft', 'test_sent', 'sending', 'sent', 'failed')),
  recipients  integer not null default 0,
  sent_count  integer not null default 0,
  failed_count integer not null default 0,
  error       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  sent_at     timestamptz
);

create table if not exists public.admin_edm_sends (
  id          uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.admin_edm_campaigns(id) on delete cascade,
  user_id     uuid references auth.users(id) on delete set null,
  to_email    text not null,
  provider_id text,
  status      text not null check (status in ('sent', 'failed', 'skipped')),
  error       text,
  created_at  timestamptz not null default now(),
  unique (campaign_id, to_email)
);
create index if not exists admin_edm_sends_user_id_idx on public.admin_edm_sends (user_id);

create table if not exists public.email_marketing_optouts (
  email      text primary key check (email = lower(email)),
  user_id    uuid references auth.users(id) on delete set null,
  source     text not null default 'link',
  created_at timestamptz not null default now()
);
create index if not exists email_marketing_optouts_user_id_idx on public.email_marketing_optouts (user_id);

-- ─── Security runs (monthly re-check results + live checks) ─────
create table if not exists public.admin_security_runs (
  id         uuid primary key default gen_random_uuid(),
  run_at     timestamptz not null default now(),
  source     text not null default 'monthly_recheck',
  summary    text not null default '',
  errors     integer not null default 0,
  warnings   integer not null default 0,
  infos      integer not null default 0,
  findings   jsonb not null default '[]'::jsonb
);
create index if not exists admin_security_runs_run_at_idx on public.admin_security_runs (run_at desc);

-- ─── Lock everything to the service role ────────────────────────
do $$
declare t text;
begin
  foreach t in array array[
    'admin_users', 'admin_devices', 'admin_feedback_triage', 'admin_ideas',
    'admin_chat_conversations', 'admin_chat_messages', 'admin_edm_campaigns',
    'admin_edm_sends', 'email_marketing_optouts', 'admin_security_runs'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

-- ─── Live security checks, read-only ────────────────────────────
-- What the database itself can tell us without the Supabase dashboard:
-- public tables without RLS, RLS tables anon/authenticated can reach but with
-- no policy, SECURITY DEFINER functions without a fixed search_path, and
-- views that run as their owner.
create or replace function public.admin_security_checks()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(f), '[]'::jsonb) from (
    select jsonb_build_object('level', 'ERROR', 'check', 'rls_disabled',
             'detail', format('Table public.%s has row level security turned off', c.relname)) as f
      from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity
    union all
    select jsonb_build_object('level', 'INFO', 'check', 'rls_no_policy',
             'detail', format('Table public.%s has RLS on and no policies (service role only)', c.relname))
      from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity
       and not exists (select 1 from pg_catalog.pg_policy p where p.polrelid = c.oid)
       and (has_table_privilege('anon', c.oid, 'select') or has_table_privilege('authenticated', c.oid, 'select'))
    union all
    select jsonb_build_object('level', 'WARN', 'check', 'definer_search_path',
             'detail', format('Function public.%s is SECURITY DEFINER with no fixed search_path', p.proname))
      from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prosecdef
       and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) cfg where cfg like 'search_path=%')
    union all
    select jsonb_build_object('level', 'ERROR', 'check', 'security_definer_view',
             'detail', format('View public.%s runs with its owner''s rights (no security_invoker)', c.relname))
      from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'v'
       and not coalesce(c.reloptions @> array['security_invoker=true'], false)
       and (has_table_privilege('anon', c.oid, 'select') or has_table_privilege('authenticated', c.oid, 'select'))
  ) s;
$$;
revoke execute on function public.admin_security_checks() from public, anon, authenticated;
grant execute on function public.admin_security_checks() to service_role;

-- ─── The owner is the first admin ───────────────────────────────
insert into public.admin_users (user_id, email)
select id, email from auth.users where email = 'yourconnectionaustralia@gmail.com'
on conflict (user_id) do nothing;
