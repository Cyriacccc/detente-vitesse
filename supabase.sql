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

-- ===== Groupes d'amis =====
create table if not exists public.groupes (
  id uuid primary key default gen_random_uuid(),
  nom text not null check (char_length(nom) between 1 and 40),
  code text not null unique,
  cree_par uuid not null references auth.users(id) on delete cascade,
  cree_le timestamptz not null default now()
);
create table if not exists public.membres (
  groupe_id uuid not null references public.groupes(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  pseudo text not null check (char_length(pseudo) between 1 and 24),
  stats jsonb not null default '{}'::jsonb,
  maj timestamptz not null default now(),
  primary key (groupe_id, user_id)
);
alter table public.groupes enable row level security;
alter table public.membres enable row level security;

create or replace function public.mes_groupes() returns setof uuid
language sql stable security definer set search_path = public as $$
  select groupe_id from public.membres where user_id = auth.uid()
$$;

drop policy if exists "voir mes groupes" on public.groupes;
create policy "voir mes groupes" on public.groupes for select to authenticated using (id in (select public.mes_groupes()));
drop policy if exists "voir les membres" on public.membres;
create policy "voir les membres" on public.membres for select to authenticated using (groupe_id in (select public.mes_groupes()));
drop policy if exists "maj ma ligne" on public.membres;
create policy "maj ma ligne" on public.membres for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "quitter" on public.membres;
create policy "quitter" on public.membres for delete to authenticated using (user_id = auth.uid());

create or replace function public.creer_groupe(p_nom text, p_pseudo text) returns json
language plpgsql security definer set search_path = public as $$
declare g uuid; c text;
begin
  if auth.uid() is null then raise exception 'non connecté'; end if;
  if (select count(*) from membres where user_id = auth.uid()) >= 10 then raise exception 'trop de groupes'; end if;
  loop
    -- 8 caractères tirés d'un UUID aléatoire (plus dur à deviner ; les anciens codes à 6 restent valables)
    c := upper(substr(md5(gen_random_uuid()::text), 1, 8));
    exit when not exists (select 1 from groupes where code = c);
  end loop;
  insert into groupes (nom, code, cree_par) values (left(trim(p_nom), 40), c, auth.uid()) returning id into g;
  insert into membres (groupe_id, user_id, pseudo) values (g, auth.uid(), left(trim(p_pseudo), 24));
  return json_build_object('id', g, 'code', c);
end $$;

create or replace function public.rejoindre_groupe(p_code text, p_pseudo text) returns json
language plpgsql security definer set search_path = public as $$
declare g uuid;
begin
  if auth.uid() is null then raise exception 'non connecté'; end if;
  select id into g from groupes where code = upper(trim(p_code));
  if g is null then raise exception 'code inconnu'; end if;
  if exists (select 1 from membres where groupe_id = g and user_id = auth.uid()) then
    update membres set pseudo = left(trim(p_pseudo), 24) where groupe_id = g and user_id = auth.uid();
    return json_build_object('id', g);
  end if;
  if (select count(*) from membres where user_id = auth.uid()) >= 10 then raise exception 'trop de groupes'; end if;
  if (select count(*) from membres where groupe_id = g) >= 30 then raise exception 'groupe complet'; end if;
  insert into membres (groupe_id, user_id, pseudo) values (g, auth.uid(), left(trim(p_pseudo), 24));
  return json_build_object('id', g);
end $$;

revoke all on function public.creer_groupe(text, text) from public, anon;
revoke all on function public.rejoindre_groupe(text, text) from public, anon;
grant execute on function public.creer_groupe(text, text) to authenticated;
grant execute on function public.rejoindre_groupe(text, text) to authenticated;
revoke all on public.membres, public.groupes from anon, authenticated;
grant select, delete on public.membres to authenticated;
grant update (pseudo, stats, maj) on public.membres to authenticated;
grant select on public.groupes to authenticated;

-- Sécurité (décembre 2026) : les stats partagées dans un groupe restent petites.
alter table public.membres drop constraint if exists stats_taille;
alter table public.membres add constraint stats_taille check (pg_column_size(stats) < 4000) not valid;

-- DupFit IA : budget total par personne (1 € par défaut, fixé sur Vercel avec DUPFIT_IA_BUDGET).
-- Le serveur ajoute le coût réel de chaque demande. Personne ne peut baisser son compteur.
create table if not exists public.cout_ia (
  user_id uuid primary key references auth.users on delete cascade,
  euros numeric(12,6) not null default 0,
  maj timestamptz not null default now()
);
alter table public.cout_ia enable row level security;
revoke all on public.cout_ia from anon, authenticated;

create or replace function public.cout_ia_total() returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce((select euros from cout_ia where user_id = auth.uid()), 0)
$$;

create or replace function public.ajouter_cout_ia(p_euros numeric) returns numeric
language plpgsql security definer set search_path = public as $$
declare v numeric;
begin
  if auth.uid() is null then raise exception 'non connecté'; end if;
  if p_euros is null or p_euros < 0 or p_euros > 10 then raise exception 'montant invalide'; end if;
  insert into cout_ia (user_id, euros) values (auth.uid(), p_euros)
  on conflict (user_id) do update set euros = cout_ia.euros + p_euros, maj = now()
  returning euros into v;
  return v;
end $$;

revoke all on function public.cout_ia_total() from public, anon;
revoke all on function public.ajouter_cout_ia(numeric) from public, anon;
grant execute on function public.cout_ia_total() to authenticated;
grant execute on function public.ajouter_cout_ia(numeric) to authenticated;

-- ===== Un seul programme de musculation et un seul plan nutrition créés par DupFit IA, par personne =====
-- Appelé par api/coach.js avec le jeton de la personne. reserver_generation compte avant l'appel à Claude (renvoie false si déjà fait) ;
-- rendre_generation annule la réservation si Claude a échoué, 2 fois au plus et dans les 15 minutes (pour éviter les abus).
create table if not exists public.generations_ia (
  user_id uuid not null references auth.users(id) on delete cascade,
  mode text not null check (mode in ('programme', 'nutrition')),
  n int not null default 0,
  rendus int not null default 0,
  maj timestamptz not null default now(),
  primary key (user_id, mode)
);
alter table public.generations_ia enable row level security;
revoke all on public.generations_ia from anon, authenticated;

create or replace function public.reserver_generation(p_mode text) returns boolean
language plpgsql security definer set search_path = public as $$
declare v int;
begin
  if auth.uid() is null then raise exception 'non connecté'; end if;
  if p_mode not in ('programme', 'nutrition') then raise exception 'mode inconnu'; end if;
  insert into generations_ia (user_id, mode, n, maj) values (auth.uid(), p_mode, 1, now())
  on conflict (user_id, mode) do update set n = generations_ia.n + 1, maj = now() where generations_ia.n < 1
  returning n into v;
  return v is not null;
end $$;
revoke all on function public.reserver_generation(text) from public, anon;
grant execute on function public.reserver_generation(text) to authenticated;

create or replace function public.rendre_generation(p_mode text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'non connecté'; end if;
  update generations_ia set n = n - 1, rendus = rendus + 1
  where user_id = auth.uid() and mode = p_mode and n > 0 and rendus < 2 and maj > now() - interval '15 minutes';
end $$;
revoke all on function public.rendre_generation(text) from public, anon;
grant execute on function public.rendre_generation(text) to authenticated;
