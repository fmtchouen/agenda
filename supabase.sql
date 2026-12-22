-- À coller une seule fois dans Supabase : SQL Editor > Run
create table if not exists public.items (
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  coll       text not null,
  id         text not null,
  data       jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, coll, id)
);

-- Chaque personne ne voit et ne modifie que ses propres lignes
alter table public.items enable row level security;
drop policy if exists "Chacun son agenda" on public.items;
create policy "Chacun son agenda" on public.items for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Personne sans connexion n'a accès à la table
revoke all on public.items from anon, authenticated;
grant select, insert, update, delete on public.items to authenticated;

-- Mise à jour instantanée entre l'iPhone et l'iPad
do $$ begin
  alter publication supabase_realtime add table public.items;
exception when duplicate_object then null; end $$;
