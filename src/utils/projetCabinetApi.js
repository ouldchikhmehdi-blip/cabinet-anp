// ============================================================
// projetCabinetApi.js — accès Supabase de la feuille de route du cabinet.
//
// Qui peut quoi est décidé par la RLS (supabase/projet_cabinet.sql) : les
// associés lisent, l'administrateur et l'agent IA écrivent. `cree_par` /
// `maj_par` et le nettoyage des espaces sont posés par un trigger.
// ============================================================
import { supabase } from '../lib/supabase'

const CHAMPS = 'id, categorie, titre, detail, nature, statut, echeance, source, ordre, cree_le, maj_le'

function normaliser({ categorie, titre, detail, nature, statut, echeance, source, ordre }) {
  return {
    categorie, titre, nature, statut, ordre,
    detail: detail || null,
    echeance: echeance || null,
    source: source || null,
  }
}

export async function chargerProjet() {
  const { data, error } = await supabase
    .from('projet_cabinet')
    .select(CHAMPS)
    .order('ordre')
    .order('cree_le')
  if (error) throw error
  return data ?? []
}

export async function ajouterLigne(ligne) {
  const { data, error } = await supabase
    .from('projet_cabinet')
    .insert(normaliser(ligne))
    .select(CHAMPS)
    .single()
  if (error) throw error
  return data
}

export async function modifierLigne(id, ligne) {
  const { data, error } = await supabase
    .from('projet_cabinet')
    .update(normaliser(ligne))
    .eq('id', id)
    .select(CHAMPS)
    .single()
  if (error) throw error
  return data
}

// Changement d'un seul champ (statut au clic, rang à la flèche).
export async function majChamps(id, champs) {
  const { data, error } = await supabase
    .from('projet_cabinet')
    .update(champs)
    .eq('id', id)
    .select(CHAMPS)
    .single()
  if (error) throw error
  return data
}

export async function supprimerLigne(id) {
  const { error } = await supabase.from('projet_cabinet').delete().eq('id', id)
  if (error) throw error
}
