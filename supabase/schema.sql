-- Run once in the Supabase SQL editor.
-- One row per signed-in user. The row holds the same JSON this browser already saves.
-- The database clock marks each save. A user can read and write only their own row.

create table if not exists public.schedules (
  user_id uuid primary key references auth.users (id) on delete cascade,
  document jsonb not null,
  updated_at timestamptz not null default now(),
  constraint schedules_document_size check (octet_length(document::text) <= 1000000)
);

alter table public.schedules enable row level security;

revoke all on public.schedules from anon;
grant select, insert, update on public.schedules to authenticated;

drop policy if exists "read own schedule" on public.schedules;
create policy "read own schedule"
  on public.schedules
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "insert own schedule" on public.schedules;
create policy "insert own schedule"
  on public.schedules
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "update own schedule" on public.schedules;
create policy "update own schedule"
  on public.schedules
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create or replace function public.touch_schedule_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists schedules_touch on public.schedules;
create trigger schedules_touch
  before insert or update on public.schedules
  for each row
  execute function public.touch_schedule_updated_at();
