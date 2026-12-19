-- À coller dans Supabase > SQL Editor > New query, puis Run.
create table if not exists public.donnees (
  user_id uuid primary key references auth.users on delete cascade,
  data jsonb not null default '{}'::jsonb,
  maj timestamptz not null default now()
);
alter table public.donnees enable row level security;
drop policy if exists "lire ses donnees" on public.donnees;
drop policy if exists "creer ses donnees" on public.donnees;
drop policy if exists "modifier ses donnees" on public.donnees;
drop policy if exists "supprimer ses donnees" on public.donnees;
create policy "lire ses donnees" on public.donnees for select to authenticated using ((select auth.uid()) = user_id);
create policy "creer ses donnees" on public.donnees for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "modifier ses donnees" on public.donnees for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "supprimer ses donnees" on public.donnees for delete to authenticated using ((select auth.uid()) = user_id);

-- Suppression de son propre compte (bouton « Supprimer mon compte »). Les séances partent avec (on delete cascade).
create or replace function public.supprimer_mon_compte()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'non connecté'; end if;
  delete from auth.users where id = auth.uid();
end; $$;
revoke all on function public.supprimer_mon_compte() from public, anon;
grant execute on function public.supprimer_mon_compte() to authenticated;

-- DupFit IA : compteur de demandes par personne et par jour (limite fixée sur Vercel, 20 par défaut)
create table if not exists public.usage_ia (
  user_id uuid not null references auth.users on delete cascade,
  jour date not null default current_date,
  n int not null default 0,
  primary key (user_id, jour)
);
alter table public.usage_ia enable row level security;
create or replace function public.compter_ia() returns int
language plpgsql security definer set search_path = public as $$
declare v int;
begin
  if auth.uid() is null then raise exception 'non connecté'; end if;
  insert into usage_ia (user_id, jour, n) values (auth.uid(), current_date, 1)
  on conflict (user_id, jour) do update set n = usage_ia.n + 1
  returning n into v;
  return v;
end $$;
revoke all on function public.compter_ia() from public, anon;
grant execute on function public.compter_ia() to authenticated;
