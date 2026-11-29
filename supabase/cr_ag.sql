-- ============================================================
-- cr_ag.sql — l'onglet « CR d'AG » : la synthèse thématique des comptes rendus
-- d'AG et de réunions d'associés (2026-11-29)
--
-- Une ligne = un onglet (une catégorie de la synthèse : règles entre associés,
-- qui fait quoi, cotations, réa, consultations…). Le texte est rangé en blocs
-- JSON (paragraphe, intertitre, liste, tableau) : rien n'est interprété comme du
-- HTML à l'affichage.
--
-- QUI PEUT QUOI (décision Mehdi, 2026-11-29)
-- • Lecture : les associés SEULEMENT — compte du cabinet (hors IADE) porteur
--   d'initiales, session 2FA. Ni les IADE, ni l'agent IA, ni un compte sans
--   initiales.
-- • Écriture : l'administrateur (Mehdi) seul, depuis le site — modifier le titre
--   et le texte d'un onglet (décision Mehdi, 2026-11-29). Ni création ni
--   suppression d'onglet depuis le site : cela reste au SQL Editor.
-- • Chaque modification archive la version précédente dans
--   cr_ag_sections_historique (lisible par l'admin seul) : c'est le filet de
--   sécurité, le contenu n'étant pas dans git.
--
-- ⚠️ Le CONTENU n'est pas dans ce dépôt, volontairement : réservé aux associés,
-- il ne doit vivre que dans la base. Le code du site est téléchargé par tous
-- les comptes (IADE compris) ; écrire la synthèse dans le code la leur livrerait.
--
-- Idempotent. À exécuter AVANT de déployer le code qui lit la table.
-- ============================================================

create table if not exists public.cr_ag_sections (
  slug     text primary key,
  ordre    integer not null default 0,
  titre    text not null,
  blocs    jsonb not null default '[]'::jsonb,
  etat_au  date,
  maj_le   timestamptz not null default now(),

  constraint cr_ag_sections_titre_non_vide check (length(btrim(titre)) > 0),
  constraint cr_ag_sections_blocs_tableau  check (jsonb_typeof(blocs) = 'array')
);

-- ---- Qui lit ----
create or replace function public.peut_lire_cr_ag()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.acces_cabinet() and exists (
    select 1 from public.profiles
    where id = auth.uid() and initiales is not null
  );
$$;

revoke all    on function public.peut_lire_cr_ag() from public, anon, authenticated;
grant execute on function public.peut_lire_cr_ag() to authenticated;

-- ---- RLS : lecture seule, associés seulement ----
alter table public.cr_ag_sections enable row level security;

revoke all on public.cr_ag_sections from anon;
revoke insert, update, delete, truncate on public.cr_ag_sections from authenticated;
grant select on public.cr_ag_sections to authenticated;

drop policy if exists cr_ag_sections_select on public.cr_ag_sections;
create policy cr_ag_sections_select
  on public.cr_ag_sections for select to authenticated
  using ( public.peut_lire_cr_ag() );

-- ============================================================
-- Édition par l'administrateur (2026-11-29)
-- ============================================================
alter table public.cr_ag_sections
  add column if not exists maj_par uuid references auth.users(id) on delete set null;

create table if not exists public.cr_ag_sections_historique (
  id          bigint generated always as identity primary key,
  slug        text not null,
  titre       text not null,
  blocs       jsonb not null,
  etat_au     date,
  maj_le      timestamptz,
  maj_par     uuid,
  archive_le  timestamptz not null default now(),
  archive_par uuid
);
create index if not exists cr_ag_sections_historique_slug_idx
  on public.cr_ag_sections_historique (slug, archive_le desc);

-- Avant chaque modification : archiver l'ancienne version, puis poser la trace
-- (qui, quand). Le slug ne change pas : c'est l'identifiant de l'onglet.
create or replace function public.cr_ag_sections_avant_maj()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.titre is distinct from old.titre or new.blocs is distinct from old.blocs then
    insert into public.cr_ag_sections_historique (slug, titre, blocs, etat_au, maj_le, maj_par, archive_par)
    values (old.slug, old.titre, old.blocs, old.etat_au, old.maj_le, old.maj_par, auth.uid());
    new.etat_au := current_date;
  end if;
  new.slug    := old.slug;
  new.titre   := btrim(new.titre);
  new.maj_le  := now();
  new.maj_par := auth.uid();
  return new;
end;
$$;

revoke execute on function public.cr_ag_sections_avant_maj() from public, anon, authenticated;

drop trigger if exists cr_ag_sections_avant_maj on public.cr_ag_sections;
create trigger cr_ag_sections_avant_maj
  before update on public.cr_ag_sections
  for each row execute function public.cr_ag_sections_avant_maj();

-- L'admin modifie le titre et les blocs, rien d'autre.
grant update (titre, blocs) on public.cr_ag_sections to authenticated;

drop policy if exists cr_ag_sections_update on public.cr_ag_sections;
create policy cr_ag_sections_update
  on public.cr_ag_sections for update to authenticated
  using      ( public.is_admin() )
  with check ( public.is_admin() );

-- Historique : l'admin seul le lit ; personne ne l'écrit à la main.
alter table public.cr_ag_sections_historique enable row level security;
revoke all on public.cr_ag_sections_historique from anon, authenticated;
grant select on public.cr_ag_sections_historique to authenticated;

drop policy if exists cr_ag_sections_historique_select on public.cr_ag_sections_historique;
create policy cr_ag_sections_historique_select
  on public.cr_ag_sections_historique for select to authenticated
  using ( public.is_admin() );
