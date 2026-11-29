// ============================================================
// ProjetCabinet — « Feuille de route » du cabinet de consultation.
//
// Tout ce qu'il y a à faire, à décider et à surveiller pour l'achat des locaux
// et l'ouverture des consultations, classé par catégorie. Les associés lisent ;
// l'administrateur et l'agent IA écrivent (RLS : supabase/projet_cabinet.sql).
// La logique (filtres, groupes, avancement, rangs) est dans utils/projetCabinet.js.
// ============================================================
import { useState, useEffect, useMemo, useCallback } from 'react'
import { useAuth } from '../auth/AuthContext'
import {
  CATEGORIES, NATURES, STATUTS, libelleNature, libelleStatut, peutEcrireProjet,
  filtrer, grouper, avancement, ordreSuivant, echangerOrdre, enRetard, formatEcheance, estLien,
} from '../utils/projetCabinet'
import { chargerProjet, ajouterLigne, modifierLigne, majChamps, supprimerLigne } from '../utils/projetCabinetApi'

const COULEURS = {
  primary: { fond: 'var(--color-primary-light)', texte: 'var(--color-primary-dark)' },
  amber:   { fond: 'var(--color-amber-light)',   texte: 'var(--color-amber)' },
  danger:  { fond: 'var(--color-danger-light)',  texte: 'var(--color-danger)' },
  neutre:  { fond: 'var(--color-bg)',            texte: 'var(--color-text-secondary)' },
}

const s = {
  carte: {
    background: 'var(--color-surface)', border: '0.5px solid var(--color-border)',
    borderRadius: 'var(--radius-lg)', marginBottom: 14, overflow: 'hidden',
  },
  champ: {
    width: '100%', padding: '8px 10px', fontSize: 13, fontFamily: 'inherit',
    border: '0.5px solid var(--color-border)', borderRadius: 'var(--radius-md)',
    background: 'var(--color-bg)', color: 'var(--color-text)',
  },
  label: { fontSize: 11, fontWeight: 500, color: 'var(--color-text-secondary)', display: 'block', marginBottom: 3 },
  bouton: {
    padding: '7px 14px', fontSize: 13, fontWeight: 500, border: 'none',
    borderRadius: 'var(--radius-md)', background: 'var(--color-primary)', color: '#fff',
  },
  discret: {
    padding: '6px 12px', fontSize: 12, border: '0.5px solid var(--color-border)',
    borderRadius: 'var(--radius-md)', background: 'var(--color-surface)', color: 'var(--color-text-secondary)',
  },
  icone: {
    width: 26, height: 26, fontSize: 12, border: '0.5px solid var(--color-border)',
    borderRadius: 6, background: 'var(--color-surface)', color: 'var(--color-text-secondary)', flexShrink: 0,
  },
}

const pastille = (actif) => ({
  padding: '4px 10px', fontSize: 12, borderRadius: 14,
  border: actif ? '0.5px solid var(--color-primary)' : '0.5px solid var(--color-border)',
  background: actif ? 'var(--color-primary-light)' : 'var(--color-surface)',
  color: actif ? 'var(--color-primary-dark)' : 'var(--color-text-secondary)',
})

const VIDE = { categorie: CATEGORIES[0], titre: '', detail: '', nature: 'action', statut: 'a_faire', echeance: '', source: '' }

function Barre({ pct }) {
  return (
    <div style={{ height: 5, borderRadius: 3, background: 'var(--color-bg)', overflow: 'hidden' }}>
      <div style={{ width: `${pct}%`, height: '100%', background: 'var(--color-success)', transition: 'width 0.2s' }} />
    </div>
  )
}

// Le rond de statut : vide = à faire, demi = en cours, plein = fait, barré = abandonné.
function Statut({ statut, onClick }) {
  const style = {
    width: 20, height: 20, borderRadius: '50%', flexShrink: 0, marginTop: 1, padding: 0,
    display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, lineHeight: 1,
    cursor: onClick ? 'pointer' : 'default',
    border: `1.5px solid ${statut === 'fait' ? 'var(--color-success)' : statut === 'en_cours' ? 'var(--color-amber)' : 'var(--color-text-tertiary)'}`,
    background: statut === 'fait' ? 'var(--color-success)' : statut === 'en_cours' ? 'var(--color-amber-light)' : 'transparent',
    color: statut === 'fait' ? '#fff' : statut === 'en_cours' ? 'var(--color-amber)' : 'var(--color-text-tertiary)',
  }
  const signe = statut === 'fait' ? '✓' : statut === 'en_cours' ? '…' : statut === 'abandonne' ? '×' : ''
  const titre = onClick ? `${libelleStatut(statut)} — cliquer pour avancer` : libelleStatut(statut)
  return onClick
    ? <button type="button" onClick={onClick} title={titre} aria-label={titre} style={style}>{signe}</button>
    : <span title={titre} style={style}>{signe}</span>
}

function Formulaire({ initial, onValider, onAnnuler, occupe }) {
  const [f, setF] = useState(initial)
  const maj = (k) => (e) => setF(prev => ({ ...prev, [k]: e.target.value }))
  const categories = CATEGORIES.includes(f.categorie) ? CATEGORIES : [...CATEGORIES, f.categorie]

  return (
    <form
      onSubmit={(e) => { e.preventDefault(); if (f.titre.trim()) onValider(f) }}
      style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 14, background: 'var(--color-surface)' }}
    >
      <div>
        <label style={s.label}>Titre</label>
        <input autoFocus value={f.titre} onChange={maj('titre')} style={s.champ} placeholder="Ce qu'il y a à faire, à décider ou à surveiller" />
      </div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ flex: '2 1 220px' }}>
          <label style={s.label}>Catégorie</label>
          <select value={f.categorie} onChange={maj('categorie')} style={s.champ}>
            {categories.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div style={{ flex: '1 1 130px' }}>
          <label style={s.label}>Nature</label>
          <select value={f.nature} onChange={maj('nature')} style={s.champ}>
            {NATURES.map(n => <option key={n.id} value={n.id}>{n.label}</option>)}
          </select>
        </div>
        <div style={{ flex: '1 1 120px' }}>
          <label style={s.label}>Statut</label>
          <select value={f.statut} onChange={maj('statut')} style={s.champ}>
            {STATUTS.map(x => <option key={x.id} value={x.id}>{x.label}</option>)}
          </select>
        </div>
        <div style={{ flex: '1 1 130px' }}>
          <label style={s.label}>Échéance (facultatif)</label>
          <input type="date" value={f.echeance ?? ''} onChange={maj('echeance')} style={s.champ} />
        </div>
      </div>
      <div>
        <label style={s.label}>Détail, notes, évolution de la réflexion</label>
        <textarea value={f.detail ?? ''} onChange={maj('detail')} rows={5} style={{ ...s.champ, resize: 'vertical', lineHeight: 1.5 }} />
      </div>
      <div>
        <label style={s.label}>Source (adresse web ou référence, facultatif)</label>
        <input value={f.source ?? ''} onChange={maj('source')} style={s.champ} />
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="submit" disabled={occupe || !f.titre.trim()} style={{ ...s.bouton, opacity: occupe || !f.titre.trim() ? 0.6 : 1 }}>
          Enregistrer
        </button>
        <button type="button" onClick={onAnnuler} style={s.discret}>Annuler</button>
      </div>
    </form>
  )
}

export default function ProjetCabinet() {
  const { profile } = useAuth()
  const ecriture = peutEcrireProjet(profile)

  const [lignes, setLignes] = useState([])
  const [charge, setCharge] = useState(true)
  const [erreur, setErreur] = useState(null)
  const [occupe, setOccupe] = useState(false)

  const [statut, setStatut] = useState('ouverts')
  const [nature, setNature] = useState('toutes')
  const [recherche, setRecherche] = useState('')
  const [replies, setReplies] = useState(() => new Set())
  const [ouvertes, setOuvertes] = useState(() => new Set())
  // null · { mode: 'ajout', categorie } · { mode: 'modif', id }
  const [edition, setEdition] = useState(null)

  const charger = useCallback(async () => {
    try {
      setLignes(await chargerProjet())
      setErreur(null)
    } catch {
      setErreur('Impossible de charger la feuille de route.')
    } finally {
      setCharge(false)
    }
  }, [])

  // Chargement initial (asynchrone).
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { charger() }, [charger])

  const filtreActif = statut !== 'ouverts' || nature !== 'toutes' || recherche.trim() !== ''
  const visibles = useMemo(() => filtrer(lignes, { statut, nature, recherche }), [lignes, statut, nature, recherche])
  const groupes = useMemo(() => {
    const g = grouper(visibles)
    if (filtreActif) return g
    // Sans filtre, toutes les catégories restent visibles, même vides : on voit
    // d'un coup d'œil ce qui n'a pas encore été pensé.
    const presentes = new Set(g.map(x => x.categorie))
    const toutes = [...g, ...CATEGORIES.filter(c => !presentes.has(c)).map(c => ({ categorie: c, lignes: [] }))]
    const rang = (c) => { const i = CATEGORIES.indexOf(c); return i < 0 ? CATEGORIES.length : i }
    return toutes.sort((a, b) => rang(a.categorie) - rang(b.categorie))
  }, [visibles, filtreActif])
  const global = useMemo(() => avancement(lignes), [lignes])

  const basculer = (set, setSet, cle) => {
    const n = new Set(set)
    if (n.has(cle)) n.delete(cle); else n.add(cle)
    setSet(n)
  }

  // Toute écriture passe par ici : un seul endroit pour l'attente et l'erreur.
  async function ecrire(action) {
    setOccupe(true); setErreur(null)
    try {
      await action()
      return true
    } catch {
      setErreur("L'enregistrement a échoué. Rien n'a été modifié ; réessayez.")
      charger()
      return false
    } finally {
      setOccupe(false)
    }
  }

  const remplacer = (maj) => setLignes(prev => prev.map(l => l.id === maj.id ? maj : l))

  async function valider(f) {
    const ok = await ecrire(async () => {
      if (edition.mode === 'modif') {
        const avant = lignes.find(l => l.id === edition.id)
        // Changer de catégorie envoie la ligne à la fin de la nouvelle.
        const ordre = avant.categorie === f.categorie ? avant.ordre : ordreSuivant(lignes, f.categorie)
        remplacer(await modifierLigne(edition.id, { ...f, ordre }))
      } else {
        const cree = await ajouterLigne({ ...f, ordre: ordreSuivant(lignes, f.categorie) })
        setLignes(prev => [...prev, cree])
      }
    })
    if (ok) setEdition(null)
  }

  // Clic sur le rond : à faire → en cours → fait → à faire.
  function avancer(l) {
    const suite = { a_faire: 'en_cours', en_cours: 'fait', fait: 'a_faire', abandonne: 'a_faire' }
    ecrire(async () => remplacer(await majChamps(l.id, { statut: suite[l.statut] })))
  }

  function deplacer(groupe, id, sens) {
    const echanges = echangerOrdre(groupe, id, sens)
    if (!echanges.length) return
    ecrire(async () => {
      for (const e of echanges) remplacer(await majChamps(e.id, { ordre: e.ordre }))
    })
  }

  function supprimer(l) {
    if (!confirm(`Supprimer définitivement « ${l.titre} » ?\n\nPour garder une trace, passez plutôt la ligne en « Abandonné ».`)) return
    ecrire(async () => {
      await supprimerLigne(l.id)
      setLignes(prev => prev.filter(x => x.id !== l.id))
    })
  }

  return (
    <div style={{ maxWidth: 980 }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap', marginBottom: 4 }}>
        <h1 style={{ fontSize: 22, fontWeight: 600, flex: 1 }}>Feuille de route — cabinet de consultation</h1>
        {ecriture && (
          <button type="button" style={s.bouton} onClick={() => setEdition({ mode: 'ajout', categorie: CATEGORIES[0] })}>
            + Ajouter une ligne
          </button>
        )}
      </div>
      <div style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 18 }}>
        Achat des locaux, financement, aménagement, logiciels, organisation des consultations, honoraires, secrétariat.
        {ecriture ? ' Vous pouvez tout modifier.' : ' Consultation seule : la feuille de route est tenue par Mehdi.'}
      </div>

      {erreur && (
        <div style={{ fontSize: 13, color: 'var(--color-danger)', background: 'var(--color-danger-light)', borderRadius: 8, padding: '10px 14px', marginBottom: 16 }}>
          {erreur}
        </div>
      )}

      {edition?.mode === 'ajout' && (
        <div style={{ ...s.carte, borderColor: 'var(--color-primary)' }}>
          <Formulaire
            key={edition.categorie}
            initial={{ ...VIDE, categorie: edition.categorie }}
            onValider={valider}
            onAnnuler={() => setEdition(null)}
            occupe={occupe}
          />
        </div>
      )}

      {/* Avancement global + filtres */}
      <div style={{ ...s.carte, padding: 14 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 8 }}>
          <span style={{ fontSize: 20, fontWeight: 600 }}>{global.pct} %</span>
          <span style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>
            {global.faits} fait{global.faits > 1 ? 's' : ''} sur {global.total}
            {global.enCours > 0 && ` · ${global.enCours} en cours`}
          </span>
        </div>
        <Barre pct={global.pct} />
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 14 }}>
          {[{ id: 'ouverts', label: 'Ce qui reste' }, { id: 'tous', label: 'Tout' }, ...STATUTS].map(x => (
            <button key={x.id} type="button" onClick={() => setStatut(x.id)} style={pastille(statut === x.id)}>{x.label}</button>
          ))}
          <span style={{ width: 1, height: 18, background: 'var(--color-border)', margin: '0 4px' }} />
          {[{ id: 'toutes', label: 'Toutes natures' }, ...NATURES].map(x => (
            <button key={x.id} type="button" onClick={() => setNature(x.id)} style={pastille(nature === x.id)}>{x.label}</button>
          ))}
          <input
            value={recherche}
            onChange={(e) => setRecherche(e.target.value)}
            placeholder="Rechercher…"
            style={{ ...s.champ, width: 180, marginLeft: 'auto', padding: '5px 10px' }}
          />
        </div>
      </div>

      {charge && <div style={{ fontSize: 13, color: 'var(--color-text-secondary)', padding: 20 }}>Chargement…</div>}

      {!charge && groupes.length === 0 && (
        <div style={{ fontSize: 13, color: 'var(--color-text-secondary)', padding: 20 }}>
          Aucune ligne ne correspond à ces filtres.
        </div>
      )}

      {!charge && groupes.map(({ categorie, lignes: duGroupe }) => {
        const av = avancement(lignes.filter(l => l.categorie === categorie))
        const replie = replies.has(categorie)
        return (
          <section key={categorie} style={s.carte}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px' }}>
              <button
                type="button"
                onClick={() => basculer(replies, setReplies, categorie)}
                aria-expanded={!replie}
                style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 8, background: 'none', border: 'none', textAlign: 'left', color: 'var(--color-text)', padding: 0 }}
              >
                <span style={{ fontSize: 10, color: 'var(--color-text-tertiary)', width: 10 }}>{replie ? '▶' : '▼'}</span>
                <span style={{ fontSize: 15, fontWeight: 600 }}>{categorie}</span>
                <span style={{ fontSize: 12, color: 'var(--color-text-tertiary)' }}>
                  {av.total > 0 ? `${av.faits}/${av.total}` : ''}
                </span>
              </button>
              {av.total > 0 && <div style={{ width: 90 }}><Barre pct={av.pct} /></div>}
              {ecriture && (
                <button type="button" style={s.discret} onClick={() => setEdition({ mode: 'ajout', categorie })}>+ Ajouter</button>
              )}
            </div>

            {!replie && duGroupe.length === 0 && (
              <div style={{ fontSize: 12, color: 'var(--color-text-tertiary)', padding: '0 14px 14px 32px' }}>
                Rien {filtreActif ? 'pour ces filtres' : 'à faire ici pour le moment'}.
              </div>
            )}

            {!replie && duGroupe.map((l, i) => {
              if (edition?.mode === 'modif' && edition.id === l.id) {
                return (
                  <div key={l.id} style={{ borderTop: '0.5px solid var(--color-border)' }}>
                    <Formulaire
                      initial={{ ...VIDE, ...l, detail: l.detail ?? '', echeance: l.echeance ?? '', source: l.source ?? '' }}
                      onValider={valider}
                      onAnnuler={() => setEdition(null)}
                      occupe={occupe}
                    />
                  </div>
                )
              }
              const nat = NATURES.find(n => n.id === l.nature)
              const coul = COULEURS[nat?.couleur ?? 'neutre']
              const ouverte = ouvertes.has(l.id)
              const aDetail = !!(l.detail || l.source)
              const retard = enRetard(l)
              const clos = l.statut === 'fait' || l.statut === 'abandonne'
              return (
                <div key={l.id} style={{ display: 'flex', gap: 10, padding: '10px 14px', borderTop: '0.5px solid var(--color-border)', alignItems: 'flex-start' }}>
                  <Statut statut={l.statut} onClick={ecriture && !occupe ? () => avancer(l) : undefined} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      onClick={aDetail ? () => basculer(ouvertes, setOuvertes, l.id) : undefined}
                      style={{ display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap', cursor: aDetail ? 'pointer' : 'default' }}
                    >
                      <span style={{
                        fontSize: 13.5, fontWeight: 500,
                        color: clos ? 'var(--color-text-tertiary)' : 'var(--color-text)',
                        textDecoration: l.statut === 'abandonne' ? 'line-through' : 'none',
                      }}>
                        {l.titre}
                      </span>
                      <span style={{ fontSize: 10.5, padding: '1px 7px', borderRadius: 10, background: coul.fond, color: coul.texte, whiteSpace: 'nowrap' }}>
                        {libelleNature(l.nature)}
                      </span>
                      {l.echeance && (
                        <span style={{ fontSize: 11, color: retard ? 'var(--color-danger)' : 'var(--color-text-tertiary)', whiteSpace: 'nowrap' }}>
                          {retard ? 'En retard · ' : 'Échéance '}{formatEcheance(l.echeance)}
                        </span>
                      )}
                      {aDetail && (
                        <span style={{ fontSize: 11, color: 'var(--color-primary)' }}>{ouverte ? 'Replier' : 'Détail'}</span>
                      )}
                    </div>
                    {ouverte && (
                      <div style={{ marginTop: 6, fontSize: 13, color: 'var(--color-text-secondary)', lineHeight: 1.55 }}>
                        {l.detail && <div style={{ whiteSpace: 'pre-wrap' }}>{l.detail}</div>}
                        {l.source && (
                          <div style={{ marginTop: 6, fontSize: 12, overflowWrap: 'anywhere' }}>
                            Source :{' '}
                            {estLien(l.source)
                              ? <a href={l.source.trim()} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--color-primary)' }}>{l.source.trim()}</a>
                              : l.source}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                  {ecriture && (
                    <div style={{ display: 'flex', gap: 4 }}>
                      {!filtreActif && (
                        <>
                          <button type="button" style={s.icone} disabled={occupe || i === 0} title="Monter" aria-label="Monter" onClick={() => deplacer(duGroupe, l.id, -1)}>↑</button>
                          <button type="button" style={s.icone} disabled={occupe || i === duGroupe.length - 1} title="Descendre" aria-label="Descendre" onClick={() => deplacer(duGroupe, l.id, 1)}>↓</button>
                        </>
                      )}
                      <button type="button" style={s.icone} disabled={occupe} title="Modifier" aria-label="Modifier" onClick={() => setEdition({ mode: 'modif', id: l.id })}>✎</button>
                      <button type="button" style={s.icone} disabled={occupe} title="Supprimer" aria-label="Supprimer" onClick={() => supprimer(l)}>🗑</button>
                    </div>
                  )}
                </div>
              )
            })}
          </section>
        )
      })}
    </div>
  )
}
