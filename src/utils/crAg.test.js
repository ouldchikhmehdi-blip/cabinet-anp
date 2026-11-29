import { describe, it, expect } from 'vitest'
import { peutLireCrAg, blocsValides, preparerSections, sectionsTrouvees, formatDate } from './crAg'

describe('qui voit l\'onglet CR d\'AG', () => {
  it('les associés, y compris l\'admin et l\'associé qui tient la compta', () => {
    expect(peutLireCrAg({ role: 'user', initiales: 'AB' })).toBe(true)
    expect(peutLireCrAg({ role: 'admin', initiales: 'MOC' })).toBe(true)
    expect(peutLireCrAg({ role: 'user', is_compta: true, initiales: 'YC' })).toBe(true)
  })

  it('ni les IADE, ni l\'agent IA, ni un compte sans initiales', () => {
    expect(peutLireCrAg({ role: 'user', is_iade: true })).toBe(false)
    expect(peutLireCrAg({ role: 'user', is_iade: true, is_agent_ia: true, initiales: 'IA' })).toBe(false)
    expect(peutLireCrAg({ role: 'user' })).toBe(false)
    expect(peutLireCrAg({ role: 'admin' })).toBe(false)
    expect(peutLireCrAg(null)).toBe(false)
  })
})

describe('les blocs d\'une section', () => {
  it('garde les blocs bien formés, écarte les autres sans planter', () => {
    const blocs = [
      { t: 'p', texte: 'Un paragraphe.' },
      { t: 'h', texte: '' },
      { t: 'liste', items: ['a', 'b'] },
      { t: 'liste', items: [] },
      { t: 'table', colonnes: ['A', 'B'], lignes: [['1', '2']] },
      { t: 'table', colonnes: ['A'], lignes: [[{ html: '<b>' }]] },
      { t: 'html', texte: '<script>' },
      null,
    ]
    expect(blocsValides(blocs).map(b => b.t)).toEqual(['p', 'liste', 'table'])
    expect(blocsValides('pas un tableau')).toEqual([])
  })

  it('trie les sections et ignore celles sans titre', () => {
    const out = preparerSections([
      { slug: 'b', titre: 'B', ordre: 20, blocs: [] },
      { slug: 'a', titre: 'A', ordre: 10, blocs: [{ t: 'p', texte: 'x' }] },
      { slug: 'c', titre: '', ordre: 5, blocs: [] },
    ])
    expect(out.map(x => x.slug)).toEqual(['a', 'b'])
  })
})

describe('la recherche', () => {
  const sections = preparerSections([
    { slug: 'rea', titre: 'Réa et USC', ordre: 1, blocs: [{ t: 'liste', items: ['VVC à changer à J15'] }] },
    { slug: 'iade', titre: 'IADE', ordre: 2, blocs: [{ t: 'table', colonnes: ['Élément'], lignes: [['Prime Ségur']] }] },
  ])

  it('trouve dans les listes et les tableaux, sans tenir compte des accents ni de la casse', () => {
    expect(sectionsTrouvees(sections, 'vvc')).toEqual(['rea'])
    expect(sectionsTrouvees(sections, 'segur prime')).toEqual(['iade'])
    expect(sectionsTrouvees(sections, 'rea')).toEqual(['rea'])
  })

  it('sans mots, toutes les sections', () => {
    expect(sectionsTrouvees(sections, '  ')).toEqual(['rea', 'iade'])
  })
})

it('formate une date ISO', () => {
  expect(formatDate('2026-11-29')).toBe('29/11/2026')
  expect(formatDate(null)).toBe('')
})
