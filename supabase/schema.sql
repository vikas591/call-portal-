create table if not exists public.profiles (
  roll_number text primary key check (char_length(roll_number) between 1 and 32),
  name text not null check (char_length(name) between 2 and 60),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- The app's server uses the publishable key, which runs as the anon role.
-- Roll-number-only accounts are not authenticated identities, so these rows
-- are publicly readable and anyone can register a roll number.
grant select, insert on table public.profiles to anon;

drop policy if exists "profiles_select_for_call_portal" on public.profiles;
create policy "profiles_select_for_call_portal"
  on public.profiles for select to anon
  using (true);

drop policy if exists "profiles_insert_for_call_portal" on public.profiles;
create policy "profiles_insert_for_call_portal"
  on public.profiles for insert to anon
  with check (
    char_length(trim(name)) between 2 and 60
    and char_length(roll_number) between 1 and 32
    and roll_number = upper(trim(roll_number))
  );
