-- ============================================================
-- projet_cabinet.sql — la feuille de route du cabinet de consultation (2026-11-29)
--
-- Les associés achètent des locaux de consultation. Cette table porte tout ce
-- qu'il y a à faire, à décider et à surveiller, classé par catégorie : une ligne
-- = une action, une décision à prendre, un point de vigilance ou une réflexion.
--
-- QUI PEUT QUOI (décision Mehdi, 2026-11-29)
-- • Lecture : les associés seulement (compte du cabinet porteur d'initiales,
--   session 2FA), l'administrateur et l'agent IA. Ni les IADE, ni le compte Compta.
-- • Écriture : l'administrateur (Mehdi) et l'agent IA, qui écrit à sa place.
--   Chaque écriture reste tracée à son uid (cree_par / maj_par).
--
-- L'agent IA reste un compte IADE, hors de acces_cabinet() : cette table est la
-- SEULE donnée du cabinet qui lui est ouverte en dehors de la gestion IADE.
--
-- La liste des catégories vit dans le code (src/utils/projetCabinet.js) : en
-- ajouter une ne demande pas de migration. La base exige seulement un libellé.
--
-- Idempotent. À exécuter dans le SQL Editor APRÈS agent_ia.sql et AVANT de
-- déployer le code qui lit la table.
-- ============================================================

create table if not exists public.projet_cabinet (
  id        uuid primary key default gen_random_uuid(),
  categorie text not null,
  titre     text not null,
  detail    text,
  nature    text not null default 'action',
  statut    text not null default 'a_faire',
  echeance  date,
  source    text,
  ordre     integer not null default 0,
  cree_par  uuid references auth.users(id) on delete set null,
  cree_le   timestamptz not null default now(),
  maj_par   uuid references auth.users(id) on delete set null,
  maj_le    timestamptz not null default now(),

  constraint projet_cabinet_categorie_non_vide check (length(btrim(categorie)) > 0),
  constraint projet_cabinet_titre_non_vide     check (length(btrim(titre)) > 0),
  constraint projet_cabinet_nature_check
    check (nature in ('action', 'decision', 'vigilance', 'reflexion')),
  constraint projet_cabinet_statut_check
    check (statut in ('a_faire', 'en_cours', 'fait', 'abandonne'))
);

create index if not exists projet_cabinet_categorie_idx
  on public.projet_cabinet (categorie, ordre);

-- ---- Qui lit, qui écrit ----
create or replace function public.peut_ecrire_projet_cabinet()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_admin() or public.is_agent_ia();
$$;

create or replace function public.peut_lire_projet_cabinet()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.peut_ecrire_projet_cabinet()
      or ( public.acces_cabinet() and exists (
             select 1 from public.profiles
             where id = auth.uid() and initiales is not null
           ) );
$$;

revoke all    on function public.peut_ecrire_projet_cabinet() from public, anon, authenticated;
grant execute on function public.peut_ecrire_projet_cabinet() to authenticated;
revoke all    on function public.peut_lire_projet_cabinet() from public, anon, authenticated;
grant execute on function public.peut_lire_projet_cabinet() to authenticated;

-- ---- Trace : qui a écrit, et quand — posé par la base, jamais par le client ----
create or replace function public.projet_cabinet_trace()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.cree_par := auth.uid();
    new.cree_le  := now();
  else
    new.cree_par := old.cree_par;
    new.cree_le  := old.cree_le;
  end if;
  new.categorie := btrim(new.categorie);
  new.titre     := btrim(new.titre);
  new.detail    := nullif(btrim(coalesce(new.detail, '')), '');
  new.source    := nullif(btrim(coalesce(new.source, '')), '');
  new.maj_par   := auth.uid();
  new.maj_le    := now();
  return new;
end;
$$;

drop trigger if exists projet_cabinet_trace on public.projet_cabinet;
create trigger projet_cabinet_trace
  before insert or update on public.projet_cabinet
  for each row execute function public.projet_cabinet_trace();

revoke execute on function public.projet_cabinet_trace() from public, anon, authenticated;

-- ---- RLS ----
alter table public.projet_cabinet enable row level security;

drop policy if exists projet_cabinet_select on public.projet_cabinet;
create policy projet_cabinet_select
  on public.projet_cabinet for select to authenticated
  using ( public.peut_lire_projet_cabinet() );

drop policy if exists projet_cabinet_insert on public.projet_cabinet;
create policy projet_cabinet_insert
  on public.projet_cabinet for insert to authenticated
  with check ( public.peut_ecrire_projet_cabinet() );

drop policy if exists projet_cabinet_update on public.projet_cabinet;
create policy projet_cabinet_update
  on public.projet_cabinet for update to authenticated
  using      ( public.peut_ecrire_projet_cabinet() )
  with check ( public.peut_ecrire_projet_cabinet() );

drop policy if exists projet_cabinet_delete on public.projet_cabinet;
create policy projet_cabinet_delete
  on public.projet_cabinet for delete to authenticated
  using ( public.peut_ecrire_projet_cabinet() );
