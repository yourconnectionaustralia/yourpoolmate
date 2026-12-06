-- File: supabase/migrations/031_feedback_triage.sql
-- Your Pool Mate — make in-app feedback something James can act on (Dec 2026).
--
-- Before: a feedback round landed in public.feedback_rounds with no sender,
-- no status and no alert, so it was only seen if someone went looking.
-- After:
--   * who sent it is stamped by the database (never trusted from the app),
--   * each round has a status James moves along (new → in_progress → done / wont_do)
--     with a short note on what was done,
--   * the feedback-alert edge function emails the round to the owner inbox once
--     (notified_at stops a repeat),
--   * public.feedback_inbox lists every note on its own row, newest open first.
--
-- RLS is unchanged: anyone signed in (or a guest) may insert; nobody but the
-- service role (dashboard, edge functions) can read or update.

alter table public.feedback_rounds
  add column if not exists user_id     uuid references auth.users(id) on delete cascade,
  add column if not exists status      text not null default 'new',
  add column if not exists action_note text,
  add column if not exists actioned_at timestamptz,
  add column if not exists notified_at timestamptz;

alter table public.feedback_rounds drop constraint if exists feedback_rounds_status_check;
alter table public.feedback_rounds add constraint feedback_rounds_status_check
  check (status in ('new', 'in_progress', 'done', 'wont_do'));

alter table public.feedback_rounds drop constraint if exists feedback_rounds_action_note_len;
alter table public.feedback_rounds add constraint feedback_rounds_action_note_len
  check (action_note is null or char_length(action_note) <= 2000);

create index if not exists feedback_rounds_status_created_idx
  on public.feedback_rounds (status, created_at desc);
create index if not exists feedback_rounds_user_id_idx
  on public.feedback_rounds (user_id);

-- The app can only send notes. Sender, status and the alert stamp are set
-- here, whatever the request carried.
create or replace function public.feedback_rounds_stamp() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.user_id      := auth.uid();
  new.submitted_by := nullif(auth.jwt() ->> 'email', '');
  new.status       := 'new';
  new.action_note  := null;
  new.actioned_at  := null;
  new.notified_at  := null;
  new.created_at   := now();
  return new;
end $$;
revoke execute on function public.feedback_rounds_stamp() from public, anon, authenticated;

drop trigger if exists feedback_rounds_stamp on public.feedback_rounds;
create trigger feedback_rounds_stamp before insert on public.feedback_rounds
  for each row execute function public.feedback_rounds_stamp();

-- Moving a round to done or won't do records when, so "what did we fix this
-- month" is one query.
create or replace function public.feedback_rounds_actioned() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status is distinct from old.status then
    new.actioned_at := case when new.status in ('done', 'wont_do') then now() else null end;
  end if;
  return new;
end $$;
revoke execute on function public.feedback_rounds_actioned() from public, anon, authenticated;

drop trigger if exists feedback_rounds_actioned on public.feedback_rounds;
create trigger feedback_rounds_actioned before update on public.feedback_rounds
  for each row execute function public.feedback_rounds_actioned();

-- One row per note, open rounds first. Service role only (dashboard).
create or replace view public.feedback_inbox
with (security_invoker = true) as
select
  r.id            as round_id,
  r.status,
  r.created_at,
  r.submitted_by,
  r.round_label,
  n.ordinality    as note_no,
  n.note ->> 'page_label' as page,
  n.note ->> 'note'       as note,
  (n.note ->> 'x') is not null as pinned_to_spot,
  r.action_note,
  r.actioned_at,
  r.device_info
from public.feedback_rounds r
cross join lateral jsonb_array_elements(r.notes) with ordinality as n(note, ordinality)
order by (r.status in ('done', 'wont_do')), r.created_at desc, n.ordinality;

revoke all on public.feedback_inbox from public, anon, authenticated;

-- ─── Triage (run in the SQL editor) ─────────────────────────────
-- What's new:        select * from feedback_inbox where status = 'new';
-- Start on one:      update feedback_rounds set status = 'in_progress' where id = '<round_id>';
-- Close it out:      update feedback_rounds set status = 'done', action_note = 'Fixed in the Dec release' where id = '<round_id>';
-- Not doing it:      update feedback_rounds set status = 'wont_do', action_note = 'Why' where id = '<round_id>';
