-- Rappels de l'agenda. À coller une seule fois dans Supabase : SQL Editor > Run
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Réglages internes, invisibles depuis l'appli
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
create table if not exists private.reglages (cle text primary key, valeur text not null);
insert into private.reglages values ('secret', gen_random_uuid()::text || gen_random_uuid()::text) on conflict do nothing;

-- Rappels à envoyer, et appareils à prévenir
create table if not exists public.rappels (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  cle     text not null,
  a       timestamptz not null,
  titre   text not null,
  texte   text not null default '',
  envoye  boolean not null default false,
  primary key (user_id, cle)
);
create index if not exists rappels_a_envoyer on public.rappels (a) where not envoye;
create table if not exists public.abonnements (
  endpoint text primary key,
  user_id  uuid not null default auth.uid() references auth.users on delete cascade,
  p256dh   text not null,
  auth     text not null,
  cree_le  timestamptz not null default now()
);
alter table public.rappels enable row level security;
alter table public.abonnements enable row level security;
drop policy if exists "Chacun ses rappels" on public.rappels;
create policy "Chacun ses rappels" on public.rappels for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "Chacun ses appareils" on public.abonnements;
create policy "Chacun ses appareils" on public.abonnements for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
revoke all on public.rappels, public.abonnements from anon, authenticated;
grant select, insert, update, delete on public.rappels, public.abonnements to authenticated;

-- L'appli envoie la liste complète des prochains rappels
create or replace function public.poser_rappels(liste jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if auth.uid() is null or jsonb_typeof(liste) <> 'array' or jsonb_array_length(liste) > 500 then
    raise exception 'liste refusée';
  end if;
  delete from public.rappels r where r.user_id = auth.uid() and (
    (not r.envoye and r.a > now() and not exists (select 1 from jsonb_array_elements(liste) x where x->>'cle' = r.cle))
    or r.a < now() - interval '7 days');
  insert into public.rappels (cle, a, titre, texte)
    select distinct on (x->>'cle') x->>'cle', (x->>'a')::timestamptz, left(x->>'titre', 200), left(x->>'texte', 300)
    from jsonb_array_elements(liste) x
  on conflict (user_id, cle) do update set titre = excluded.titre, texte = excluded.texte where not public.rappels.envoye;
end $$;

-- Un appareil s'abonne aux notifications
create or replace function public.abonner(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or p_endpoint !~ '^https://' or length(p_endpoint) > 1000 then raise exception 'appareil refusé'; end if;
  insert into public.abonnements (endpoint, user_id, p256dh, auth) values (p_endpoint, auth.uid(), p_p256dh, p_auth)
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth;
end $$;

-- Clé publique des notifications (créée par la fonction « Rappels »)
create or replace function public.cle_notifications() returns text
language sql stable security definer set search_path = '' as $$
  select valeur from private.reglages where cle = 'vapid_public' $$;

revoke all on function public.poser_rappels(jsonb), public.abonner(text, text, text), public.cle_notifications() from public, anon;
grant execute on function public.poser_rappels(jsonb), public.abonner(text, text, text), public.cle_notifications() to authenticated;

-- Chaque minute : s'il y a un rappel à envoyer, on réveille la fonction « Rappels »
create or replace function private.reveiller() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from private.reglages where cle = 'vapid_public')
     or exists (select 1 from public.rappels where not envoye and a <= now()) then
    perform net.http_post(
      url := 'https://xouhfelpqotympruxfhu.supabase.co/functions/v1/Rappels',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-agenda-secret', (select valeur from private.reglages where cle = 'secret')),
      body := '{}'::jsonb);
  end if;
end $$;
revoke all on function private.reveiller() from public, anon, authenticated;
select cron.schedule('agenda-rappels', '* * * * *', 'select private.reveiller()');
