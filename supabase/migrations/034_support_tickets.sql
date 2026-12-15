-- File: supabase/migrations/034_support_tickets.sql
-- Your Pool Mate — support email log (Dec 2026).
--
-- Every email to the support inbox (a Resend inbox) becomes a ticket with a
-- short reference (YPM-1001), and every message in and out is kept against it.
-- Written only by the support-inbound edge function (service role) and by the
-- daily support review. Members and guests can't read or write any of it.
--
--   public.support_tickets   one row per email thread
--   public.support_messages  one row per email in or out
--   public.support_queue     open tickets, oldest first (service role only)
--
-- The automatic emails are OFF until James turns them on:
--   update public.app_config set value = 'on', updated_at = now() where key in ('support_auto_ack', 'support_auto_answer');
-- Turn either off again with value = 'off'.

create sequence if not exists public.support_ticket_ref_seq start with 1001;

create table if not exists public.support_tickets (
  id                uuid primary key default gen_random_uuid(),
  ref               text not null unique default ('YPM-' || nextval('public.support_ticket_ref_seq')),
  inbox_id          text not null,
  inbox_thread_id   text not null unique,
  customer_email    text not null,
  customer_name     text,
  user_id           uuid references auth.users(id) on delete set null,
  subject           text,
  category          text not null default 'unsorted',
  priority          text not null default 'normal',
  status            text not null default 'new',
  summary           text,
  internal_note     text,
  pr_url            text,
  acknowledged_at   timestamptz,
  last_inbound_at   timestamptz,
  last_outbound_at  timestamptz,
  resolved_at       timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint support_tickets_category_check check (category in
    ('unsorted', 'how_to', 'bug', 'billing', 'account', 'pool_advice', 'feature_request', 'feedback', 'complaint', 'spam', 'other')),
  constraint support_tickets_priority_check check (priority in ('normal', 'high', 'urgent')),
  constraint support_tickets_status_check check (status in
    ('new', 'acknowledged', 'drafted', 'needs_james', 'waiting_on_customer', 'resolved', 'spam')),
  constraint support_tickets_text_len check (
    char_length(customer_email) <= 320
    and (customer_name is null or char_length(customer_name) <= 200)
    and (subject is null or char_length(subject) <= 500)
    and (summary is null or char_length(summary) <= 2000)
    and (internal_note is null or char_length(internal_note) <= 4000)
    and (pr_url is null or char_length(pr_url) <= 300))
);

alter table public.support_tickets enable row level security;
revoke all on public.support_tickets from anon, authenticated;

create index if not exists support_tickets_status_idx on public.support_tickets (status, created_at);
create index if not exists support_tickets_email_idx on public.support_tickets (lower(customer_email), acknowledged_at desc);
create index if not exists support_tickets_user_id_idx on public.support_tickets (user_id);

create table if not exists public.support_messages (
  id               uuid primary key default gen_random_uuid(),
  ticket_id        uuid not null references public.support_tickets(id) on delete cascade,
  resend_email_id  text not null unique,
  direction        text not null check (direction in ('inbound', 'outbound')),
  source           text,
  from_addr        text,
  subject          text,
  body_text        text,
  attachment_count integer not null default 0,
  received_at      timestamptz not null default now(),
  created_at       timestamptz not null default now(),
  constraint support_messages_body_len check (body_text is null or char_length(body_text) <= 20000)
);

alter table public.support_messages enable row level security;
revoke all on public.support_messages from anon, authenticated;

create index if not exists support_messages_ticket_idx on public.support_messages (ticket_id, received_at);

-- Link the ticket to the member's account by email, so the review can see
-- their plan, trial and recent tests. Done here so it is never trusted from
-- the request.
create or replace function public.support_tickets_link_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.customer_email := lower(trim(new.customer_email));
  if new.user_id is null then
    select u.id into new.user_id
    from auth.users u
    where lower(u.email) = new.customer_email
    limit 1;
  end if;
  return new;
end $$;
revoke execute on function public.support_tickets_link_user() from public, anon, authenticated;

drop trigger if exists support_tickets_link_user on public.support_tickets;
create trigger support_tickets_link_user before insert on public.support_tickets
  for each row execute function public.support_tickets_link_user();

create or replace function public.support_tickets_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  if new.status is distinct from old.status then
    new.resolved_at := case when new.status in ('resolved', 'spam') then now() else null end;
  end if;
  return new;
end $$;
revoke execute on function public.support_tickets_touch() from public, anon, authenticated;

drop trigger if exists support_tickets_touch on public.support_tickets;
create trigger support_tickets_touch before update on public.support_tickets
  for each row execute function public.support_tickets_touch();

-- Open tickets, oldest first. Service role only (dashboard, daily review).
create or replace view public.support_queue
with (security_invoker = true) as
select
  t.ref, t.status, t.category, t.priority, t.customer_email, t.subject,
  t.user_id is not null as is_member,
  t.created_at, t.last_inbound_at, t.last_outbound_at, t.summary, t.pr_url, t.id
from public.support_tickets t
where t.status not in ('resolved', 'spam')
order by (t.priority = 'urgent') desc, (t.priority = 'high') desc, t.created_at;
revoke all on public.support_queue from anon, authenticated;

-- Switches for the automatic emails. Both off until James says go.
--   support_auto_ack:    the "got it" note on a new request
--   support_auto_answer: confident, checked how-to answers (needs support_auto_ack on too)
insert into public.app_config (key, value)
values ('support_auto_ack', 'off'), ('support_auto_answer', 'off')
on conflict (key) do nothing;
