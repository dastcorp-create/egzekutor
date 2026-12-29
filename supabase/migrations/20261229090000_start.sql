-- Egzekutor: tabele, reguły i uprawnienia.
-- Wklej całość w Supabase: SQL Editor, potem Run. Uruchamia się w całości albo wcale.
begin;

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  title text not null check (btrim(title) <> '' and char_length(title) <= 160),
  category text not null default 'Inne' check (category in ('Oferty', 'Aktualizacje', 'Zarządcze', 'Rekrutacja', 'Projekty', 'Marketing', 'Finanse', 'Zespół', 'Prawne', 'Inne')),
  type text not null default 'moje' check (type in ('moje', 'czekam', 'decyzja')),
  who text not null default 'Ja' check (btrim(who) <> ''),
  due date not null,
  due_first date not null,
  priority smallint not null default 2 check (priority in (1, 2, 3)),
  next_step text not null default '',
  start_when text not null default '',
  measure text not null default '',
  check_on date,
  note text not null default '',
  status text not null default 'open' check (status in ('open', 'done', 'dropped')),
  done_on date,
  moves integer not null default 0 check (moves >= 0),
  last_move_on date,
  last_move_reason text not null default '',
  nudges integer not null default 0 check (nudges >= 0),
  last_nudge_on date,
  constraint czekam_na_kogos check (type <> 'czekam' or lower(btrim(who)) <> 'ja'),
  constraint data_zamkniecia check ((status = 'open') = (done_on is null))
);
create index tasks_user_idx on public.tasks (user_id);

create table public.mail_log (
  user_id uuid not null references auth.users (id) on delete cascade,
  date date not null,
  state text not null check (state in ('sending', 'sent', 'failed')),
  updated_at timestamptz not null default now(),
  overdue integer not null default 0 check (overdue >= 0),
  primary key (user_id, date)
);

-- Reguły terminów pilnowane przez bazę, niezależnie od aplikacji.
create function public.tasks_rules() returns trigger
language plpgsql set search_path = '' as $$
declare
  today date := (now() at time zone 'Europe/Warsaw')::date;
begin
  if tg_op = 'INSERT' then
    if new.due < today then raise exception 'Termin z przeszłości' using errcode = 'check_violation'; end if;
    new.created_at := now();
    new.due_first := new.due;
    new.moves := 0;
    new.last_move_on := null;
    new.last_move_reason := '';
  else
    new.id := old.id;
    new.user_id := old.user_id;
    new.created_at := old.created_at;
    new.due_first := old.due_first;
    new.moves := old.moves;
    new.last_move_on := old.last_move_on;
    if new.due <> old.due and new.due < today then raise exception 'Termin z przeszłości' using errcode = 'check_violation'; end if;
    if new.due > old.due then
      if btrim(new.last_move_reason) = '' then raise exception 'Przesunięcie wymaga powodu' using errcode = 'check_violation'; end if;
      new.moves := old.moves + 1;
      new.last_move_on := today;
    else
      new.last_move_reason := old.last_move_reason;
    end if;
  end if;
  new.updated_at := clock_timestamp();
  return new;
end $$;
revoke all on function public.tasks_rules() from public, anon, authenticated;

create trigger tasks_rules before insert or update on public.tasks for each row execute function public.tasks_rules();

-- Dostęp: niezalogowany nic, zalogowany tylko swoje wiersze.
alter table public.tasks enable row level security;
alter table public.mail_log enable row level security;

revoke all on public.tasks, public.mail_log from public, anon, authenticated, service_role;
grant select, insert, update on public.tasks to authenticated;
grant select on public.mail_log to authenticated;
-- Skrypt porannego maila: czyta zadania, prowadzi dziennik wysyłki.
grant select on public.tasks to service_role;
grant select, insert, update on public.mail_log to service_role;

create policy "swoje: odczyt" on public.tasks for select to authenticated using ((select auth.uid()) = user_id);
create policy "swoje: dodawanie" on public.tasks for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "swoje: zmiana" on public.tasks for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "swoje: odczyt" on public.mail_log for select to authenticated using ((select auth.uid()) = user_id);

commit;
