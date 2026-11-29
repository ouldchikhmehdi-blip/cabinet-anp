// ============================================================
// projetCabinet.js — logique pure de la feuille de route du cabinet de
// consultation (achat des locaux, banque, logiciels, secrétariat…).
//
// La liste des catégories vit ICI, pas en base : en ajouter une se fait en une
// ligne, sans migration (cf. supabase/projet_cabinet.sql). Une ligne dont la
// catégorie n'est plus dans la liste reste affichée, en fin de page.
// ============================================================

export const CATEGORIES = [
  'Gouvernance et associés',
  'Achat et montage juridique',
  'Banque et financement',
  'Locaux, normes et travaux',
  'Mobilier et matériel',
  'Logiciels et numérique',
  'Organisation des consultations',
  'Honoraires et dépassements',
  'Secrétariat et ressources humaines',
  'Assurances, contrats et administratif',
]

// La nature dit ce qu'est la ligne ; le statut, où elle en est.
export const NATURES = [
  { id: 'action',    label: 'À faire',      couleur: 'primary' },
  { id: 'decision',  label: 'À décider',    couleur: 'amber' },
  { id: 'vigilance', label: 'Piège à éviter', couleur: 'danger' },
  { id: 'reflexion', label: 'Réflexion',    couleur: 'neutre' },
]

export const STATUTS = [
  { id: 'a_faire',   label: 'À faire' },
  { id: 'en_cours',  label: 'En cours' },
  { id: 'fait',      label: 'Fait' },
  { id: 'abandonne', label: 'Abandonné' },
]

export const libelleNature = (id) => NATURES.find(n => n.id === id)?.label ?? id
export const libelleStatut = (id) => STATUTS.find(s => s.id === id)?.label ?? id

// Qui écrit : l'administrateur et l'agent IA. La base tranche (RLS) ; ceci ne
// sert qu'à montrer ou cacher les boutons.
export const peutEcrireProjet = (profile) =>
  profile?.role === 'admin' || (profile?.is_iade === true && profile?.is_agent_ia === true)

// Qui lit : les associés (porteurs d'initiales), l'administrateur, l'agent IA.
export const peutLireProjet = (profile) =>
  peutEcrireProjet(profile) || (profile?.is_iade !== true && !!profile?.initiales)

// Une ligne est « close » quand il n'y a plus rien à en attendre.
export const estClose = (ligne) => ligne.statut === 'fait' || ligne.statut === 'abandonne'

const sansAccent = (s) => (s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

// Filtre d'affichage : statut ('tous' | 'ouverts' | id de statut), nature
// ('toutes' | id) et recherche libre dans le titre, le détail et la source.
export function filtrer(lignes, { statut = 'ouverts', nature = 'toutes', recherche = '' } = {}) {
  const q = sansAccent(recherche.trim())
  return lignes.filter(l => {
    if (statut === 'ouverts' ? estClose(l) : statut !== 'tous' && l.statut !== statut) return false
    if (nature !== 'toutes' && l.nature !== nature) return false
    if (q && !sansAccent(`${l.titre} ${l.detail ?? ''} ${l.source ?? ''}`).includes(q)) return false
    return true
  })
}

// Groupes dans l'ordre de CATEGORIES ; les catégories inconnues suivent, par
// ordre alphabétique. Dans un groupe : `ordre`, puis date de création.
export function grouper(lignes) {
  const parCat = new Map()
  for (const l of lignes) {
    if (!parCat.has(l.categorie)) parCat.set(l.categorie, [])
    parCat.get(l.categorie).push(l)
  }
  const inconnues = [...parCat.keys()].filter(c => !CATEGORIES.includes(c)).sort((a, b) => a.localeCompare(b, 'fr'))
  return [...CATEGORIES, ...inconnues]
    .filter(c => parCat.has(c))
    .map(c => ({
      categorie: c,
      lignes: parCat.get(c).slice().sort((a, b) =>
        (a.ordre - b.ordre) || String(a.cree_le ?? '').localeCompare(String(b.cree_le ?? ''))),
    }))
}

// Avancement : les lignes abandonnées et les réflexions ne comptent pas — on ne
// « termine » pas une réflexion.
export function avancement(lignes) {
  const utiles = lignes.filter(l => l.statut !== 'abandonne' && l.nature !== 'reflexion')
  const faits = utiles.filter(l => l.statut === 'fait').length
  return {
    total: utiles.length,
    faits,
    enCours: utiles.filter(l => l.statut === 'en_cours').length,
    pct: utiles.length ? Math.round((faits / utiles.length) * 100) : 0,
  }
}

// Rang d'une nouvelle ligne : à la fin de sa catégorie.
export function ordreSuivant(lignes, categorie) {
  const rangs = lignes.filter(l => l.categorie === categorie).map(l => l.ordre ?? 0)
  return rangs.length ? Math.max(...rangs) + 10 : 10
}

// Monter / descendre une ligne dans sa catégorie : renvoie les deux lignes dont
// le rang change ({ id, ordre }), ou [] si elle est déjà au bout.
export function echangerOrdre(groupe, id, sens) {
  const i = groupe.findIndex(l => l.id === id)
  const j = i + sens
  if (i < 0 || j < 0 || j >= groupe.length) return []
  const a = groupe[i], b = groupe[j]
  // Deux rangs égaux (lignes importées ensemble) : on les écarte au passage.
  const ordreA = b.ordre === a.ordre ? a.ordre + sens : b.ordre
  return [{ id: a.id, ordre: ordreA }, { id: b.id, ordre: a.ordre }]
}

// Échéance dépassée sur une ligne encore ouverte.
export function enRetard(ligne, aujourdhui = new Date().toISOString().slice(0, 10)) {
  return !!ligne.echeance && !estClose(ligne) && ligne.echeance < aujourdhui
}

export function formatEcheance(iso) {
  if (!iso) return ''
  const [a, m, j] = iso.split('-')
  return `${j}/${m}/${a}`
}

// Une source n'est rendue cliquable que si c'est une adresse web.
export const estLien = (s) => /^https?:\/\/\S+$/i.test((s ?? '').trim())
