// ============================================================
// CrAg — « CR d'AG » : la synthèse thématique des comptes rendus d'AG et de
// réunions d'associés, un onglet par catégorie.
//
// Réservé aux associés (RLS : supabase/cr_ag.sql). Lecture seule : le contenu
// se met à jour en base. Les blocs sont rendus en texte, jamais en HTML.
// ============================================================
import { useState, useEffect, useMemo, useCallback } from 'react'
import { preparerSections, sectionsTrouvees, formatDate } from '../utils/crAg'
import { chargerSectionsCrAg } from '../utils/crAgApi'

const s = {
  carte: {
    background: 'var(--color-surface)', border: '0.5px solid var(--color-border)',
    borderRadius: 'var(--radius-lg)', padding: '18px 20px',
  },
  p: { fontSize: 14, lineHeight: 1.6, color: 'var(--color-text)', margin: '0 0 12px' },
  h: { fontSize: 15, fontWeight: 600, color: 'var(--color-text)', margin: '20px 0 8px' },
  liste: { fontSize: 14, lineHeight: 1.6, color: 'var(--color-text)', margin: '0 0 12px', paddingLeft: 22 },
  champ: {
    padding: '7px 10px', fontSize: 13, fontFamily: 'inherit', minWidth: 0,
    border: '0.5px solid var(--color-border)', borderRadius: 'var(--radius-md)',
    background: 'var(--color-bg)', color: 'var(--color-text)',
  },
  th: {
    textAlign: 'left', fontWeight: 600, fontSize: 12, padding: '8px 10px',
    color: 'var(--color-text-secondary)', background: 'var(--color-bg)',
    borderBottom: '0.5px solid var(--color-border)', verticalAlign: 'bottom',
  },
  td: {
    fontSize: 13, lineHeight: 1.5, padding: '8px 10px', verticalAlign: 'top',
    borderBottom: '0.5px solid var(--color-border)', color: 'var(--color-text)',
  },
}

const onglet = (actif, estompe) => ({
  padding: '6px 12px', fontSize: 13, borderRadius: 16, cursor: 'pointer',
  border: actif ? '0.5px solid var(--color-primary)' : '0.5px solid var(--color-border)',
  background: actif ? 'var(--color-primary-light)' : 'var(--color-surface)',
  color: actif ? 'var(--color-primary-dark)' : 'var(--color-text-secondary)',
  fontWeight: actif ? 600 : 400,
  opacity: estompe ? 0.4 : 1,
})

function Tableau({ colonnes, lignes }) {
  return (
    <div style={{ overflowX: 'auto', margin: '0 0 14px', border: '0.5px solid var(--color-border)', borderRadius: 'var(--radius-md)' }}>
      <table style={{ borderCollapse: 'collapse', width: '100%', minWidth: colonnes.length > 2 ? 640 : 0 }}>
        <thead>
          <tr>{colonnes.map((c, i) => <th key={i} style={s.th}>{c}</th>)}</tr>
        </thead>
        <tbody>
          {lignes.map((l, i) => (
            <tr key={i}>
              {colonnes.map((_, j) => (
                <td key={j} style={{ ...s.td, fontWeight: j === 0 ? 500 : 400, minWidth: j === 0 ? 120 : 90 }}>
                  {l[j] ?? ''}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Bloc({ bloc }) {
  if (bloc.t === 'h') return <h2 style={s.h}>{bloc.texte}</h2>
  if (bloc.t === 'p') return <p style={s.p}>{bloc.texte}</p>
  if (bloc.t === 'liste') {
    const Liste = bloc.numerotee ? 'ol' : 'ul'
    return (
      <Liste style={s.liste}>
        {bloc.items.map((item, i) => <li key={i} style={{ marginBottom: 4 }}>{item}</li>)}
      </Liste>
    )
  }
  if (bloc.t === 'table') return <Tableau colonnes={bloc.colonnes} lignes={bloc.lignes} />
  return null
}

export default function CrAg() {
  const [sections, setSections] = useState([])
  const [charge, setCharge] = useState(true)
  const [erreur, setErreur] = useState(null)
  const [actif, setActif] = useState(null)
  const [recherche, setRecherche] = useState('')

  const charger = useCallback(async () => {
    try {
      setSections(preparerSections(await chargerSectionsCrAg()))
      setErreur(null)
    } catch {
      setErreur('Impossible de charger les comptes rendus.')
    } finally {
      setCharge(false)
    }
  }, [])

  // Chargement initial (asynchrone).
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { charger() }, [charger])

  const trouvees = useMemo(() => new Set(sectionsTrouvees(sections, recherche)), [sections, recherche])
  const enRecherche = recherche.trim() !== ''
  // L'onglet affiché : celui choisi, sinon le premier — et pendant une recherche,
  // le premier qui contient les mots si celui choisi n'en contient pas.
  const courante = useMemo(() => {
    const choisie = sections.find(x => x.slug === actif) ?? sections[0]
    if (!enRecherche || !choisie || trouvees.has(choisie.slug)) return choisie
    return sections.find(x => trouvees.has(x.slug)) ?? choisie
  }, [sections, actif, enRecherche, trouvees])
  const etatAu = sections.map(x => x.etat_au).filter(Boolean).sort().at(-1)

  return (
    <div style={{ maxWidth: 980 }}>
      <h1 style={{ fontSize: 22, fontWeight: 600, marginBottom: 4 }}>Comptes rendus d'AG</h1>
      <div style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 16 }}>
        Les règles en vigueur dans le groupe, par thème, tirées des comptes rendus d'AG de 09/2018 à 11/2026.
        {etatAu && <> État au {formatDate(etatAu)}.</>} Réservé aux associés.
      </div>

      {erreur && (
        <div style={{ fontSize: 13, color: 'var(--color-danger)', background: 'var(--color-danger-light)', borderRadius: 8, padding: '10px 14px', marginBottom: 16 }}>
          {erreur}
        </div>
      )}
      {charge && <div style={{ fontSize: 13, color: 'var(--color-text-secondary)', padding: 20 }}>Chargement…</div>}
      {!charge && !erreur && sections.length === 0 && (
        <div style={{ ...s.carte, fontSize: 13, color: 'var(--color-text-secondary)' }}>Aucun compte rendu pour l'instant.</div>
      )}

      {!charge && sections.length > 0 && (
        <>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
            <input
              type="search" value={recherche} onChange={e => setRecherche(e.target.value)}
              placeholder="Chercher (ex. remplacement, VVC, prime)" aria-label="Chercher dans les comptes rendus"
              style={{ ...s.champ, flex: '1 1 260px', maxWidth: 380 }}
            />
            {enRecherche && (
              <span style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>
                {trouvees.size === 0 ? 'Aucun onglet ne contient ces mots.'
                  : trouvees.size === 1 ? '1 onglet contient ces mots.' : `${trouvees.size} onglets contiennent ces mots.`}
              </span>
            )}
          </div>

          <div role="tablist" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 16 }}>
            {sections.map(x => (
              <button
                key={x.slug} type="button" role="tab"
                aria-selected={courante?.slug === x.slug}
                onClick={() => setActif(x.slug)}
                style={onglet(courante?.slug === x.slug, enRecherche && !trouvees.has(x.slug))}
              >
                {x.titre}
              </button>
            ))}
          </div>

          {courante && (
            <div role="tabpanel" style={s.carte}>
              <h2 style={{ fontSize: 18, fontWeight: 600, margin: '0 0 12px' }}>{courante.titre}</h2>
              {courante.blocs.map((b, i) => <Bloc key={i} bloc={b} />)}
            </div>
          )}
        </>
      )}
    </div>
  )
}
