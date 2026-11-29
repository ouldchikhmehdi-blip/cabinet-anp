// ============================================================
// EditeurSection — modifier le titre et le texte d'un onglet « CR d'AG »
// (administrateur seul ; la base le vérifie, cf. supabase/cr_ag.sql).
//
// Le texte se modifie bloc par bloc : paragraphe, intertitre, liste (une ligne
// = un point), tableau (cellule par cellule). Les blocs se déplacent, s'ajoutent
// et se suppriment. Rien n'est écrit en base avant « Enregistrer » ; chaque
// enregistrement archive la version précédente, que l'on peut reprendre ici.
// ============================================================
import { useState, useEffect, useLayoutEffect, useRef } from 'react'
import { nouveauBloc, deplacer, nettoyerBlocs, blocsValides } from '../../utils/crAg'
import { chargerHistoriqueCrAg } from '../../utils/crAgApi'

const LIBELLES = { p: 'Paragraphe', h: 'Intertitre', liste: 'Liste', table: 'Tableau' }

const st = {
  champ: {
    width: '100%', padding: '7px 9px', fontSize: 13, lineHeight: 1.5, fontFamily: 'inherit',
    border: '0.5px solid var(--color-border)', borderRadius: 'var(--radius-md)',
    background: 'var(--color-bg)', color: 'var(--color-text)', resize: 'vertical', boxSizing: 'border-box',
  },
  bloc: {
    border: '0.5px solid var(--color-border)', borderRadius: 'var(--radius-md)',
    padding: 10, marginBottom: 10, background: 'var(--color-surface)',
  },
  icone: {
    minWidth: 28, height: 26, padding: '0 6px', fontSize: 12, border: '0.5px solid var(--color-border)',
    borderRadius: 6, background: 'var(--color-surface)', color: 'var(--color-text-secondary)', cursor: 'pointer',
  },
  petit: {
    padding: '5px 10px', fontSize: 12, border: '0.5px solid var(--color-border)',
    borderRadius: 'var(--radius-md)', background: 'var(--color-surface)', color: 'var(--color-text-secondary)', cursor: 'pointer',
  },
  bouton: {
    padding: '8px 16px', fontSize: 13, fontWeight: 500, border: 'none',
    borderRadius: 'var(--radius-md)', background: 'var(--color-primary)', color: '#fff', cursor: 'pointer',
  },
}

// Zone de texte qui prend la hauteur de son contenu : tout le texte d'une
// cellule ou d'un paragraphe reste visible, quelle que soit la largeur.
function AutoTexte({ value, minRows = 2, style, ...props }) {
  const ref = useRef(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight + 2}px`
  }, [value])
  return <textarea ref={ref} value={value} rows={minRows} style={{ ...style, overflow: 'hidden', resize: 'none' }} {...props} />
}

function Tableau({ bloc, onChange }) {
  const { colonnes, lignes } = bloc
  const majCellule = (i, j, v) => onChange({ ...bloc, lignes: lignes.map((l, a) => a === i ? colonnes.map((_, b) => b === j ? v : (l[b] ?? '')) : l) })
  const majColonne = (j, v) => onChange({ ...bloc, colonnes: colonnes.map((c, b) => b === j ? v : c) })
  const ajouterLigne = () => onChange({ ...bloc, lignes: [...lignes, colonnes.map(() => '')] })
  const retirerLigne = (i) => onChange({ ...bloc, lignes: lignes.filter((_, a) => a !== i) })
  const ajouterColonne = () => onChange({ ...bloc, colonnes: [...colonnes, ''], lignes: lignes.map(l => [...l, '']) })
  const retirerColonne = (j) => {
    if (colonnes.length <= 1) return
    if (lignes.some(l => (l[j] ?? '').trim()) && !window.confirm(`Supprimer la colonne « ${colonnes[j] || j + 1} » et son contenu ?`)) return
    onChange({ ...bloc, colonnes: colonnes.filter((_, b) => b !== j), lignes: lignes.map(l => l.filter((_, b) => b !== j)) })
  }

  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ borderCollapse: 'collapse', width: '100%', minWidth: colonnes.length * 170 }}>
        <thead>
          <tr>
            {colonnes.map((c, j) => (
              <th key={j} style={{ padding: 3, verticalAlign: 'top' }}>
                <div style={{ display: 'flex', gap: 4 }}>
                  <input value={c} onChange={e => majColonne(j, e.target.value)} placeholder="Colonne"
                         aria-label={`Titre de la colonne ${j + 1}`} style={{ ...st.champ, fontWeight: 600 }} />
                  <button type="button" style={st.icone} onClick={() => retirerColonne(j)}
                          title="Supprimer la colonne" aria-label="Supprimer la colonne" disabled={colonnes.length <= 1}>✕</button>
                </div>
              </th>
            ))}
            <th style={{ width: 34 }} />
          </tr>
        </thead>
        <tbody>
          {lignes.map((l, i) => (
            <tr key={i}>
              {colonnes.map((_, j) => (
                <td key={j} style={{ padding: 3, verticalAlign: 'top' }}>
                  <AutoTexte value={l[j] ?? ''} onChange={e => majCellule(i, j, e.target.value)}
                            minRows={2} aria-label={`Ligne ${i + 1}, colonne ${j + 1}`} style={st.champ} />
                </td>
              ))}
              <td style={{ padding: 3, verticalAlign: 'top' }}>
                <button type="button" style={st.icone} onClick={() => retirerLigne(i)}
                        title="Supprimer la ligne" aria-label={`Supprimer la ligne ${i + 1}`}>✕</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
        <button type="button" style={st.petit} onClick={ajouterLigne}>+ Ligne</button>
        <button type="button" style={st.petit} onClick={ajouterColonne}>+ Colonne</button>
      </div>
    </div>
  )
}

function ChampBloc({ bloc, onChange }) {
  if (bloc.t === 'h') {
    return <input value={bloc.texte} onChange={e => onChange({ ...bloc, texte: e.target.value })}
                  placeholder="Intertitre" aria-label="Intertitre" style={{ ...st.champ, fontWeight: 600, fontSize: 14 }} />
  }
  if (bloc.t === 'p') {
    return <AutoTexte value={bloc.texte} onChange={e => onChange({ ...bloc, texte: e.target.value })}
                     minRows={3} placeholder="Paragraphe" aria-label="Paragraphe" style={st.champ} />
  }
  if (bloc.t === 'liste') {
    const texte = bloc.items.join('\n')
    return (
      <div>
        <AutoTexte value={texte} onChange={e => onChange({ ...bloc, items: e.target.value.split('\n') })}
                  minRows={3} placeholder="Un point par ligne" aria-label="Liste, un point par ligne" style={st.champ} />
        <label style={{ fontSize: 12, color: 'var(--color-text-secondary)', display: 'inline-flex', gap: 6, alignItems: 'center', marginTop: 4 }}>
          <input type="checkbox" checked={!!bloc.numerotee} onChange={e => onChange({ ...bloc, numerotee: e.target.checked })} />
          Liste numérotée
        </label>
      </div>
    )
  }
  if (bloc.t === 'table') return <Tableau bloc={bloc} onChange={onChange} />
  return null
}

const fmtHorodatage = (iso) => {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })
}

function Historique({ slug, onReprendre }) {
  const [versions, setVersions] = useState(null)
  const [erreur, setErreur] = useState(false)
  useEffect(() => {
    let actif = true
    chargerHistoriqueCrAg(slug)
      .then(v => { if (actif) setVersions(v) })
      .catch(() => { if (actif) setErreur(true) })
    return () => { actif = false }
  }, [slug])

  if (erreur) return <div style={{ fontSize: 12, color: 'var(--color-danger)' }}>Historique indisponible.</div>
  if (!versions) return <div style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>Chargement de l'historique…</div>
  if (!versions.length) return <div style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>Aucune version précédente : cet onglet n'a pas encore été modifié depuis le site.</div>
  return (
    <ul style={{ listStyle: 'none', padding: 0, margin: 0, fontSize: 12 }}>
      {versions.map(v => (
        <li key={v.id} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '4px 0', borderBottom: '0.5px solid var(--color-border)' }}>
          <span style={{ flex: 1, color: 'var(--color-text-secondary)' }}>Version remplacée le {fmtHorodatage(v.archive_le)} — « {v.titre} »</span>
          <button type="button" style={st.petit} onClick={() => onReprendre(v)}>Reprendre</button>
        </li>
      ))}
    </ul>
  )
}

/**
 * brouillon : { titre, blocs } — tenu par la page, pour qu'elle sache s'il y a
 * des changements non enregistrés.
 */
export default function EditeurSection({ slug, brouillon, onChange, onEnregistrer, onAnnuler, occupe, modifie }) {
  const [voirHistorique, setVoirHistorique] = useState(false)
  const { titre, blocs } = brouillon
  const majBlocs = (nouveaux) => onChange({ ...brouillon, blocs: nouveaux })
  const majBloc = (i, b) => majBlocs(blocs.map((x, a) => a === i ? b : x))
  const retirer = (i) => {
    const b = blocs[i]
    const vide = nettoyerBlocs([b]).length === 0
    if (!vide && !window.confirm(`Supprimer ce bloc (${LIBELLES[b.t].toLowerCase()}) ?`)) return
    majBlocs(blocs.filter((_, a) => a !== i))
  }
  const reprendre = (v) => {
    if (modifie && !window.confirm('Remplacer le brouillon en cours par cette version ?')) return
    onChange({ titre: v.titre, blocs: blocsValides(v.blocs) })
    setVoirHistorique(false)
  }

  return (
    <div>
      <label style={{ fontSize: 11, fontWeight: 500, color: 'var(--color-text-secondary)', display: 'block', marginBottom: 3 }}>Titre de l'onglet</label>
      <input value={titre} onChange={e => onChange({ ...brouillon, titre: e.target.value })}
             aria-label="Titre de l'onglet" style={{ ...st.champ, fontSize: 15, fontWeight: 600, marginBottom: 14 }} />

      {blocs.map((b, i) => (
        <div key={i} style={st.bloc}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
            <span style={{ flex: 1, fontSize: 11, fontWeight: 600, letterSpacing: '0.03em', textTransform: 'uppercase', color: 'var(--color-text-tertiary)' }}>
              {LIBELLES[b.t]}
            </span>
            <button type="button" style={st.icone} onClick={() => majBlocs(deplacer(blocs, i, -1))} disabled={i === 0} title="Monter" aria-label="Monter le bloc">↑</button>
            <button type="button" style={st.icone} onClick={() => majBlocs(deplacer(blocs, i, 1))} disabled={i === blocs.length - 1} title="Descendre" aria-label="Descendre le bloc">↓</button>
            <button type="button" style={st.icone} onClick={() => retirer(i)} title="Supprimer le bloc" aria-label="Supprimer le bloc">✕</button>
          </div>
          <ChampBloc bloc={b} onChange={(nb) => majBloc(i, nb)} />
        </div>
      ))}

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', margin: '4px 0 18px' }}>
        <span style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>Ajouter à la fin :</span>
        {['p', 'h', 'liste', 'table'].map(t => (
          <button key={t} type="button" style={st.petit} onClick={() => majBlocs([...blocs, nouveauBloc(t)])}>+ {LIBELLES[t]}</button>
        ))}
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', position: 'sticky', bottom: 0, background: 'var(--color-surface)', padding: '10px 0', borderTop: '0.5px solid var(--color-border)' }}>
        <button type="button" style={{ ...st.bouton, opacity: occupe || !modifie ? 0.6 : 1 }} disabled={occupe || !modifie} onClick={onEnregistrer}>
          {occupe ? 'Enregistrement…' : 'Enregistrer'}
        </button>
        <button type="button" style={{ ...st.petit, padding: '8px 14px', fontSize: 13 }} disabled={occupe} onClick={onAnnuler}>Annuler</button>
        <span style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>
          {modifie ? 'Modifications non enregistrées.' : 'Aucune modification.'}
        </span>
        <button type="button" style={{ ...st.petit, marginLeft: 'auto' }} onClick={() => setVoirHistorique(v => !v)}>
          {voirHistorique ? 'Masquer l\'historique' : 'Versions précédentes'}
        </button>
      </div>
      {voirHistorique && <div style={{ marginTop: 8 }}><Historique slug={slug} onReprendre={reprendre} /></div>}
    </div>
  )
}
