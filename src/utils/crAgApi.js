// ============================================================
// crAgApi.js — lecture de la synthèse des CR d'AG (table cr_ag_sections).
//
// Lecture seule : la RLS (supabase/cr_ag.sql) ne l'ouvre qu'aux associés, et
// aucune écriture n'est possible depuis le site.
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
