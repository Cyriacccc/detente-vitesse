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

-- ===== Notifications : rappels de séance et de nutrition =====
-- Toutes les 10 minutes, pg_cron appelle api/rappels (Vercel) avec le mot de passe de push_config ; api/rappels demande à rappels_dus
-- les notifications à envoyer (d'après la partie "push" des données de chaque personne) et les envoie aux téléphones abonnés.
-- Les valeurs secrètes de push_config (mot de passe, clé privée) ne sont jamais écrites dans ce fichier : elles sont insérées à part.
create extension if not exists pg_net;
create extension if not exists pg_cron;

create table if not exists public.push_abos (
  endpoint text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  p256dh text not null,
  auth text not null,
  maj timestamptz not null default now()
);
create table if not exists public.push_config (
  id int primary key default 1 check (id = 1),
  secret text not null,
  vapid_pub text not null,
  vapid_priv text not null
);
create table if not exists public.push_envoyes (
  user_id uuid not null references auth.users(id) on delete cascade,
  cle text not null,
  le timestamptz not null default now(),
  primary key (user_id, cle)
);
alter table public.push_abos enable row level security;
alter table public.push_config enable row level security;
alter table public.push_envoyes enable row level security;
revoke all on public.push_abos, public.push_config, public.push_envoyes from anon, authenticated;

-- Abonnement d'un téléphone (appelé par l'appli, personne connectée). 10 appareils au plus par personne.
create or replace function public.enregistrer_push(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'non connecté'; end if;
  if p_endpoint !~ '^https://' or length(p_endpoint) > 1000 or length(p_p256dh) > 200 or length(p_auth) > 100 then raise exception 'abonnement invalide'; end if;
  insert into push_abos (endpoint, user_id, p256dh, auth) values (p_endpoint, auth.uid(), p_p256dh, p_auth)
  on conflict (endpoint) do update set user_id = auth.uid(), p256dh = excluded.p256dh, auth = excluded.auth, maj = now();
  delete from push_abos where user_id = auth.uid() and endpoint in
    (select endpoint from push_abos where user_id = auth.uid() order by maj desc offset 10);
end $$;
create or replace function public.retirer_push(p_endpoint text) returns void
language sql security definer set search_path = public as $$
  delete from push_abos where endpoint = p_endpoint and user_id = auth.uid();
$$;
revoke all on function public.enregistrer_push(text, text, text), public.retirer_push(text) from public, anon;
grant execute on function public.enregistrer_push(text, text, text), public.retirer_push(text) to authenticated;

-- Notifications dues dans les 20 dernières minutes (chacune n'est envoyée qu'une fois, grâce à push_envoyes).
-- data.push = {tz, av (minutes avant la séance), fin (ms), seances:[{j 1=lundi..7, h "18:00", t titre}], n:["13:30","20:30"], pesee:"08:00"}
create or replace function public.rappels_dus(p_secret text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  cfg push_config; r record; d jsonb; nut jsonb; s jsonb; h text; loc timestamp; t timestamp; k int;
  envois jsonb := '[]'; jour text; mange int; obj int; corps text;
begin
  select * into cfg from push_config where id = 1;
  if cfg.secret is null or p_secret is distinct from cfg.secret then raise exception 'refusé'; end if;
  delete from push_envoyes where le < now() - interval '3 days';
  for r in select dn.user_id, dn.data from donnees dn
           where dn.data ? 'push' and exists (select 1 from push_abos a where a.user_id = dn.user_id) loop
    begin
      d := r.data->'push'; nut := r.data->'nut';
      loc := now() at time zone coalesce(nullif(d->>'tz', ''), 'Europe/Paris');
      -- Séances : rappel "av" minutes avant (aujourd'hui ou demain, pour une séance tôt le matin)
      if coalesce((d->>'fin')::bigint, 0) = 0 or (d->>'fin')::bigint > extract(epoch from now()) * 1000 then
        for s in select * from jsonb_array_elements(coalesce(d->'seances', '[]')) loop
          for k in 0..1 loop
            t := (loc::date + k) + (s->>'h')::time;
            if extract(isodow from t) = (s->>'j')::int
               and t - make_interval(mins => coalesce((d->>'av')::int, 120)) between loc - interval '20 minutes' and loc then
              insert into push_envoyes (user_id, cle) values (r.user_id, 's' || to_char(t, 'YYYYMMDDHH24MI')) on conflict do nothing;
              if found then envois := envois || jsonb_build_object('u', r.user_id, 'titre', 'Séance à ' || (s->>'h'),
                'corps', left(coalesce(s->>'t', 'Ta séance'), 80) || ' : prépare tes affaires, on y va !', 'url', './#programmes'); end if;
            end if;
          end loop;
        end loop;
      end if;
      -- Nutrition : calories mangées et restantes, aux heures choisies
      if nut ? 'plan' then
        jour := to_char(loc, 'YYYY-MM-DD');
        for h in select jsonb_array_elements_text(coalesce(d->'n', '[]')) loop
          t := loc::date + h::time;
          if t between loc - interval '20 minutes' and loc then
            insert into push_envoyes (user_id, cle) values (r.user_id, 'n' || to_char(t, 'YYYYMMDDHH24MI')) on conflict do nothing;
            if found then
              mange := round(coalesce((nut->'j'->>jour)::numeric, 0));
              obj := round(coalesce((nut->'o'->>jour)::numeric, (nut->'plan'->>'calories')::numeric));
              corps := case
                when mange = 0 then 'Rien de noté pour l''instant. Ton objectif du jour : ' || replace(to_char(obj, 'FM999,999'), ',', ' ') || ' kcal.'
                when obj - mange > obj * 0.05 then 'Tu as mangé ' || replace(to_char(mange, 'FM999,999'), ',', ' ') || ' kcal. Il t''en reste '
                  || replace(to_char(obj - mange, 'FM999,999'), ',', ' ') || ' pour atteindre ' || replace(to_char(obj, 'FM999,999'), ',', ' ') || '.'
                when mange - obj > obj * 0.1 then 'Tu as mangé ' || replace(to_char(mange, 'FM999,999'), ',', ' ') || ' kcal : '
                  || replace(to_char(mange - obj, 'FM999,999'), ',', ' ') || ' au-dessus de ton objectif.'
                else 'Tu as mangé ' || replace(to_char(mange, 'FM999,999'), ',', ' ') || ' kcal : objectif du jour atteint !' end;
              envois := envois || jsonb_build_object('u', r.user_id, 'titre', 'Tes calories du jour', 'corps', corps, 'url', './#suivi');
            end if;
          end if;
        end loop;
        -- Pesée du lundi
        if d ? 'pesee' and extract(isodow from loc) = 1 then
          t := loc::date + (d->>'pesee')::time;
          if t between loc - interval '20 minutes' and loc then
            insert into push_envoyes (user_id, cle) values (r.user_id, 'p' || to_char(t, 'YYYYMMDD')) on conflict do nothing;
            if found then envois := envois || jsonb_build_object('u', r.user_id, 'titre', 'C''est lundi : pesée',
              'corps', 'Pèse-toi avant le petit-déjeuner et note ton poids dans DupFit.', 'url', './#suivi'); end if;
          end if;
        end if;
      end if;
    exception when others then null; -- une donnée abîmée ne bloque pas les autres personnes
    end;
  end loop;
  return jsonb_build_object('pub', cfg.vapid_pub, 'priv', cfg.vapid_priv, 'envois',
    (select coalesce(jsonb_agg(jsonb_build_object('endpoint', a.endpoint, 'p256dh', a.p256dh, 'auth', a.auth,
       'titre', e->>'titre', 'corps', e->>'corps', 'url', e->>'url')), '[]')
     from jsonb_array_elements(envois) e join push_abos a on a.user_id = (e->>'u')::uuid));
end $$;
-- Appareil qui n'existe plus (le service de notifications répond 404/410)
create or replace function public.push_oublier(p_secret text, p_endpoint text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_secret is distinct from (select secret from push_config where id = 1) then raise exception 'refusé'; end if;
  delete from push_abos where endpoint = p_endpoint;
end $$;
-- Appelables sans compte (par api/rappels), mais inutilisables sans le mot de passe de push_config.
revoke all on function public.rappels_dus(text), public.push_oublier(text, text) from public;
grant execute on function public.rappels_dus(text), public.push_oublier(text, text) to anon, authenticated;

-- Toutes les 10 minutes (le mot de passe est lu dans push_config au moment de l'appel)
select cron.schedule('dupfit-rappels', '*/10 * * * *', $cron$
  select net.http_post(
    url := 'https://dupfit.vercel.app/api/rappels',
    headers := jsonb_build_object('content-type', 'application/json', 'x-rappels', (select secret from public.push_config where id = 1)),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000)
$cron$);
