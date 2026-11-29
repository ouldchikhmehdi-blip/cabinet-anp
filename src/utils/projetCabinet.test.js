import { describe, it, expect } from 'vitest'
import {
  CATEGORIES, filtrer, grouper, avancement, ordreSuivant, echangerOrdre,
  enRetard, estLien, peutEcrireProjet, peutLireProjet,
} from './projetCabinet'

const L = (o) => ({ id: o.id ?? 'x', categorie: CATEGORIES[0], titre: 't', nature: 'action', statut: 'a_faire', ordre: 10, ...o })

describe('droits', () => {
  it('écriture : admin et agent IA seulement', () => {
    expect(peutEcrireProjet({ role: 'admin' })).toBe(true)
    expect(peutEcrireProjet({ role: 'user', is_iade: true, is_agent_ia: true })).toBe(true)
    expect(peutEcrireProjet({ role: 'user', initiales: 'AB' })).toBe(false)
    expect(peutEcrireProjet({ role: 'user', is_iade: true })).toBe(false)
  })
  it('lecture : associés, pas le compte sans initiales ni les IADE', () => {
    expect(peutLireProjet({ role: 'user', initiales: 'AB' })).toBe(true)
    expect(peutLireProjet({ role: 'user', is_compta: true })).toBe(false)
    expect(peutLireProjet({ role: 'user', is_iade: true })).toBe(false)
    expect(peutLireProjet(null)).toBe(false)
  })
})

describe('filtrer', () => {
  const lignes = [
    L({ id: 'a', titre: 'Prêt bancaire', statut: 'a_faire' }),
    L({ id: 'b', titre: 'Notaire', statut: 'fait' }),
    L({ id: 'c', titre: 'Crédit-bail', statut: 'abandonne', nature: 'decision' }),
    L({ id: 'd', titre: 'Devis', detail: 'obligatoire au-delà du seuil', statut: 'en_cours', nature: 'vigilance' }),
  ]
  it('par défaut, masque le fait et l’abandonné', () => {
    expect(filtrer(lignes).map(l => l.id)).toEqual(['a', 'd'])
  })
  it('filtre par statut, par nature et par recherche sans accent', () => {
    expect(filtrer(lignes, { statut: 'tous' })).toHaveLength(4)
    expect(filtrer(lignes, { statut: 'fait' }).map(l => l.id)).toEqual(['b'])
    expect(filtrer(lignes, { statut: 'tous', nature: 'decision' }).map(l => l.id)).toEqual(['c'])
    expect(filtrer(lignes, { statut: 'tous', recherche: 'pret' }).map(l => l.id)).toEqual(['a'])
    expect(filtrer(lignes, { statut: 'tous', recherche: 'au-dela' }).map(l => l.id)).toEqual(['d'])
  })
})

describe('grouper', () => {
  it('suit l’ordre des catégories, puis les inconnues, et trie par rang', () => {
    const g = grouper([
      L({ id: 'a', categorie: 'Zèbre', ordre: 10 }),
      L({ id: 'b', categorie: CATEGORIES[2], ordre: 20 }),
      L({ id: 'c', categorie: CATEGORIES[2], ordre: 10 }),
      L({ id: 'd', categorie: CATEGORIES[0], ordre: 10 }),
    ])
    expect(g.map(x => x.categorie)).toEqual([CATEGORIES[0], CATEGORIES[2], 'Zèbre'])
    expect(g[1].lignes.map(l => l.id)).toEqual(['c', 'b'])
  })
  it('liste vide → aucun groupe', () => {
    expect(grouper([])).toEqual([])
  })
})

describe('avancement', () => {
  it('ignore les réflexions et l’abandonné', () => {
    const a = avancement([
      L({ statut: 'fait' }), L({ statut: 'en_cours' }), L({ statut: 'a_faire' }), L({ statut: 'a_faire' }),
      L({ statut: 'abandonne' }), L({ nature: 'reflexion' }),
    ])
    expect(a).toEqual({ total: 4, faits: 1, enCours: 1, pct: 25 })
  })
  it('vide → 0 %, sans division par zéro', () => {
    expect(avancement([])).toEqual({ total: 0, faits: 0, enCours: 0, pct: 0 })
  })
})

describe('ordre', () => {
  it('nouvelle ligne en fin de catégorie', () => {
    expect(ordreSuivant([], CATEGORIES[0])).toBe(10)
    expect(ordreSuivant([L({ ordre: 30 }), L({ ordre: 10 })], CATEGORIES[0])).toBe(40)
  })
  it('échange deux rangs voisins, rien au bout de la liste', () => {
    const g = [L({ id: 'a', ordre: 10 }), L({ id: 'b', ordre: 20 })]
    expect(echangerOrdre(g, 'a', 1)).toEqual([{ id: 'a', ordre: 20 }, { id: 'b', ordre: 10 }])
    expect(echangerOrdre(g, 'a', -1)).toEqual([])
    expect(echangerOrdre(g, 'b', 1)).toEqual([])
  })
  it('rangs égaux : les écarte', () => {
    const g = [L({ id: 'a', ordre: 10 }), L({ id: 'b', ordre: 10 })]
    expect(echangerOrdre(g, 'a', 1)).toEqual([{ id: 'a', ordre: 11 }, { id: 'b', ordre: 10 }])
  })
})

describe('divers', () => {
  it('retard : échéance passée sur une ligne ouverte', () => {
    expect(enRetard(L({ echeance: '2026-01-01' }), '2026-06-01')).toBe(true)
    expect(enRetard(L({ echeance: '2026-01-01', statut: 'fait' }), '2026-06-01')).toBe(false)
    expect(enRetard(L({}), '2026-06-01')).toBe(false)
  })
  it('lien : seulement une adresse web', () => {
    expect(estLien('https://exemple.fr/page')).toBe(true)
    expect(estLien('Convention collective, art. 4')).toBe(false)
    expect(estLien('javascript:alert(1)')).toBe(false)
  })
})
