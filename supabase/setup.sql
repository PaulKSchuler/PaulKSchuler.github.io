-- Wall of appreciation: database setup for Supabase.
-- Run once in the Supabase dashboard under SQL Editor > New query.
--
-- What this does
--   * Visitors can add entries, but every entry starts as approved = false.
--   * Visitors can only read entries where approved = true.
--   * You approve an entry by ticking "approved" in Table Editor > appreciations.
--   * Visitors cannot set "approved", read unapproved entries, edit or delete.
--   * No IP address, email or user id is stored.

create table if not exists public.appreciations (
	id              bigint generated always as identity primary key,
	created_at      timestamptz not null default now(),
	text            text not null
	                check (char_length(text) between 3 and 200
	                       and text !~* '(https?://|www\.)'),
	country_id      text not null check (country_id ~ '^[0-9]{3}$'),   -- ISO 3166-1 numeric, e.g. 724 = Spain
	from_country_id text check (from_country_id is null or from_country_id ~ '^[0-9]{3}$'),
	approved        boolean not null default false
);

alter table public.appreciations enable row level security;

-- Visitors (the "anon" role) may read approved rows only.
drop policy if exists "read approved" on public.appreciations;
create policy "read approved" on public.appreciations
	for select to anon using (approved);

-- Visitors may insert. Column grants below stop them from setting "approved".
drop policy if exists "insert pending" on public.appreciations;
create policy "insert pending" on public.appreciations
	for insert to anon with check (true);

revoke all on public.appreciations from anon, authenticated;
grant select (id, created_at, text, country_id, from_country_id) on public.appreciations to anon;
grant insert (text, country_id, from_country_id) on public.appreciations to anon;

-- Flood guard: refuse new entries when 15 arrived in the last 10 minutes.
-- This limits abuse without storing anything that identifies a visitor.
create or replace function public.appreciations_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
	if (select count(*) from public.appreciations
	    where created_at > now() - interval '10 minutes') >= 15 then
		raise exception 'Too many submissions at the moment, please try again later.';
	end if;
	new.text := btrim(new.text);
	new.approved := false;
	return new;
end;
$$;

drop trigger if exists appreciations_guard on public.appreciations;
create trigger appreciations_guard
	before insert on public.appreciations
	for each row execute function public.appreciations_guard();
