create table if not exists public.vaults (
  user_id uuid primary key references auth.users(id) on delete cascade,
  ciphertext text not null,
  updated_at timestamptz not null default now()
);
alter table public.vaults enable row level security;
revoke all on public.vaults from anon, authenticated;
grant select, insert, update on public.vaults to authenticated;
drop policy if exists "Users read own vault" on public.vaults;
drop policy if exists "Users insert own vault" on public.vaults;
drop policy if exists "Users update own vault" on public.vaults;
create policy "Users read own vault" on public.vaults for select to authenticated using (auth.uid() = user_id);
create policy "Users insert own vault" on public.vaults for insert to authenticated with check (auth.uid() = user_id);
create policy "Users update own vault" on public.vaults for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
