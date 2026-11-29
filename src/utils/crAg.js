// ============================================================
// crAg.js — l'onglet « CR d'AG » : qui le voit, et comment lire ses blocs.
//
// Le contenu (la synthèse thématique des comptes rendus d'AG) vit dans la table
// `cr_ag_sections`, réservée aux associés par la RLS (supabase/cr_ag.sql). Il
// n'est PAS dans le code : le code est téléchargé par tous les comptes.
//
// Une section = un onglet. Ses `blocs` sont du JSON simple, jamais du HTML :
//   { t: 'p', texte }                       paragraphe
//   { t: 'h', texte }                       intertitre
//   { t: 'liste', items, numerotee? }       liste à puces ou numérotée
//   { t: 'table', colonnes, lignes }        tableau
// ============================================================

// Qui voit l'onglet : les associés — compte du cabinet (hors IADE, donc hors
// agent IA) porteur d'initiales. La base tranche (RLS) ; ceci ne sert qu'au menu.
export const peutLireCrAg = (profile) =>
  !!profile && profile.is_iade !== true && !!profile.initiales

// Qui modifie les textes depuis le site : l'administrateur (Mehdi) seul. La base
// tranche (policy cr_ag_sections_update) ; ceci ne sert qu'à montrer le bouton.
export const peutModifierCrAg = (profile) => profile?.role === 'admin' && peutLireCrAg(profile)

const estTexte = (v) => typeof v === 'string' && v.trim() !== ''
const estListeDeTextes = (v) => Array.isArray(v) && v.every(x => typeof x === 'string')

// Ne garde que les blocs bien formés : un bloc abîmé en base ne doit pas faire
// tomber la page, il disparaît simplement.
export function blocsValides(blocs) {
  if (!Array.isArray(blocs)) return []
  return blocs.filter(b => {
    if (!b || typeof b !== 'object') return false
    if (b.t === 'p' || b.t === 'h') return estTexte(b.texte)
    if (b.t === 'liste') return estListeDeTextes(b.items) && b.items.length > 0
    if (b.t === 'table') {
      return estListeDeTextes(b.colonnes) && b.colonnes.length > 0 &&
        Array.isArray(b.lignes) && b.lignes.every(estListeDeTextes)
    }
    return false
  })
}

// Sections triées, chacune avec ses seuls blocs valides.
export function preparerSections(lignes) {
  return (Array.isArray(lignes) ? lignes : [])
    .filter(l => l && estTexte(l.slug) && estTexte(l.titre))
    .map(l => ({ ...l, blocs: blocsValides(l.blocs) }))
    .sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0))
}

const sansAccent = (s) => (s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

// Tout le texte d'une section, pour la recherche.
function texteSection(section) {
  const morceaux = [section.titre]
  for (const b of section.blocs) {
    if (b.t === 'p' || b.t === 'h') morceaux.push(b.texte)
    else if (b.t === 'liste') morceaux.push(...b.items)
    else if (b.t === 'table') morceaux.push(...b.colonnes, ...b.lignes.flat())
  }
  return sansAccent(morceaux.join(' '))
}

// Les sections qui contiennent tous les mots cherchés (accents et casse ignorés).
export function sectionsTrouvees(sections, recherche) {
  const mots = sansAccent(recherche).split(/\s+/).filter(Boolean)
  if (mots.length === 0) return sections.map(s => s.slug)
  return sections.filter(s => {
    const texte = texteSection(s)
    return mots.every(m => texte.includes(m))
  }).map(s => s.slug)
}

// « 2026-11-29 » → « 29/11/2026 »
export function formatDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '')
  return m ? `${m[3]}/${m[2]}/${m[1]}` : ''
}

// ---- Édition ----

// Un bloc vide de chaque type, prêt à remplir.
export function nouveauBloc(t) {
  if (t === 'h') return { t: 'h', texte: '' }
  if (t === 'liste') return { t: 'liste', items: [''] }
  if (t === 'table') return { t: 'table', colonnes: ['', ''], lignes: [['', '']] }
  return { t: 'p', texte: '' }
}

const net = (v) => (typeof v === 'string' ? v : '').trim()

// Le brouillon tel qu'il part en base : espaces retirés, lignes de liste vides
// supprimées, cellules ajustées au nombre de colonnes, blocs vides écartés.
export function nettoyerBlocs(blocs) {
  const out = []
  for (const b of Array.isArray(blocs) ? blocs : []) {
    if (!b) continue
    if (b.t === 'p' || b.t === 'h') {
      const texte = net(b.texte)
      if (texte) out.push({ t: b.t, texte })
    } else if (b.t === 'liste') {
      const items = (b.items ?? []).map(net).filter(Boolean)
      if (items.length) out.push(b.numerotee ? { t: 'liste', numerotee: true, items } : { t: 'liste', items })
    } else if (b.t === 'table') {
      const colonnes = (b.colonnes ?? []).map(net)
      if (!colonnes.length || colonnes.every(c => !c)) continue
      const lignes = (b.lignes ?? [])
        .map(l => colonnes.map((_, j) => net(l?.[j])))
        .filter(l => l.some(Boolean))
      out.push({ t: 'table', colonnes, lignes })
    }
  }
  return out
}

// Vrai si le brouillon diffère de ce qui est en base (une fois nettoyé).
export function brouillonModifie(section, brouillon) {
  if (!section || !brouillon) return false
  return net(brouillon.titre) !== net(section.titre) ||
    JSON.stringify(nettoyerBlocs(brouillon.blocs)) !== JSON.stringify(nettoyerBlocs(section.blocs))
}

// Déplace l'élément d'indice i de `pas` (-1 / +1) dans une copie du tableau.
export function deplacer(liste, i, pas) {
  const j = i + pas
  if (j < 0 || j >= liste.length) return liste
  const copie = [...liste]
  ;[copie[i], copie[j]] = [copie[j], copie[i]]
  return copie
}
