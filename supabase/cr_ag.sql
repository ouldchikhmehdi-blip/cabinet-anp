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
-- • Écriture : personne depuis le site. Aucune policy d'écriture : le contenu se
--   met à jour par le SQL Editor (ou le connecteur), qui contourne la RLS.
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
