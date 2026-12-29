-- Egzekutor: poranne powiadomienie w telefonie.
-- Wklej całość w Supabase: SQL Editor, potem Run. Uruchamia się w całości albo wcale.
begin;

-- Telefony, które zgodziły się na powiadomienia.
create table public.push_subs (
  endpoint text primary key check (endpoint like 'https://%' and char_length(endpoint) <= 2000),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  p256dh text not null check (char_length(p256dh) between 40 and 200),
  auth text not null check (char_length(auth) between 10 and 100),
  created_at timestamptz not null default now()
);
create index push_subs_user_idx on public.push_subs (user_id);

-- Klucz, którym skrypt podpisuje powiadomienia. Tworzy go sam przy pierwszym uruchomieniu.
-- Aplikacja widzi tylko część publiczną.
create table public.push_keys (
  id smallint primary key default 1 check (id = 1),
  public_key text not null,
  private_key text not null
);

alter table public.push_subs enable row level security;
alter table public.push_keys enable row level security;
revoke all on public.push_subs, public.push_keys from public, anon, authenticated, service_role;

grant select, insert, delete on public.push_subs to authenticated;
grant select, delete on public.push_subs to service_role;
grant select (id, public_key) on public.push_keys to authenticated;
grant select, insert on public.push_keys to service_role;

create policy "swoje: odczyt" on public.push_subs for select to authenticated using ((select auth.uid()) = user_id);
create policy "swoje: dodawanie" on public.push_subs for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "swoje: usuwanie" on public.push_subs for delete to authenticated using ((select auth.uid()) = user_id);
create policy "zalogowany: klucz publiczny" on public.push_keys for select to authenticated using (true);

commit;
