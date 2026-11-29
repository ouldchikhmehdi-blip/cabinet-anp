// ============================================================
// crAgApi.js — lecture de la synthèse des CR d'AG (table cr_ag_sections).
//
// La RLS (supabase/cr_ag.sql) ouvre la lecture aux associés et la modification
// (titre et blocs) à l'administrateur seul ; chaque modification archive la
// version précédente dans cr_ag_sections_historique.
// ============================================================
import { supabase } from '../lib/supabase'

export async function chargerSectionsCrAg() {
  const { data, error } = await supabase
    .from('cr_ag_sections')
    .select('slug, ordre, titre, blocs, etat_au')
    .order('ordre')
  if (error) throw error
  return data ?? []
}

// Enregistre le titre et les blocs d'un onglet. Une écriture refusée par la RLS
// ne modifie aucune ligne : `.single()` la fait alors échouer, au lieu de la
// laisser passer pour un succès.
export async function enregistrerSectionCrAg(slug, { titre, blocs }) {
  const { data, error } = await supabase
    .from('cr_ag_sections')
    .update({ titre, blocs })
    .eq('slug', slug)
    .select('slug, ordre, titre, blocs, etat_au')
    .single()
  if (error) throw error
  return data
}

// Les versions archivées d'un onglet, la plus récente d'abord (admin seul).
export async function chargerHistoriqueCrAg(slug) {
  const { data, error } = await supabase
    .from('cr_ag_sections_historique')
    .select('id, titre, blocs, archive_le')
    .eq('slug', slug)
    .order('archive_le', { ascending: false })
    .limit(30)
  if (error) throw error
  return data ?? []
}
