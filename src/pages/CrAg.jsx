// ============================================================
// CrAg — « CR d'AG » : la synthèse thématique des comptes rendus d'AG et de
// réunions d'associés, un onglet par catégorie.
//
// Réservé aux associés (RLS : supabase/cr_ag.sql). L'administrateur modifie le
// titre et le texte de chaque onglet depuis le site (EditeurSection) ; chaque
// enregistrement archive la version précédente. Les blocs sont rendus en texte,
// jamais en HTML.
// ============================================================
import { useState, useEffect, useMemo, useCallback } from 'react'
import { useAuth } from '../auth/AuthContext'
import {
  preparerSections, sectionsTrouvees, formatDate, peutModifierCrAg, nettoyerBlocs, brouillonModifie,
} from '../utils/crAg'
import { chargerSectionsCrAg, enregistrerSectionCrAg } from '../utils/crAgApi'
import { definirGardeNavigation } from '../utils/gardeNavigation'
import EditeurSection from '../components/crAg/EditeurSection'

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

// Copie profonde : le brouillon ne doit jamais toucher la section affichée.
const copier = (v) => JSON.parse(JSON.stringify(v))

export default function CrAg() {
  const { profile } = useAuth()
  const ecriture = peutModifierCrAg(profile)
  // null, ou { slug, brouillon: { titre, blocs } } pendant une modification.
  const [edition, setEdition] = useState(null)
  const [occupe, setOccupe] = useState(false)
  const [succes, setSucces] = useState(null)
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

  const enCours = edition ? sections.find(x => x.slug === edition.slug) : null
  const modifie = !!edition && brouillonModifie(enCours, edition.brouillon)

  // Changements non enregistrés : on prévient avant de quitter la page (menu,
  // déconnexion, fermeture de l'onglet du navigateur).
  useEffect(() => {
    if (!modifie) { definirGardeNavigation(null); return undefined }
    definirGardeNavigation(() => window.confirm('Des modifications ne sont pas enregistrées. Quitter quand même ?'))
    const avantDepart = (e) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', avantDepart)
    return () => { definirGardeNavigation(null); window.removeEventListener('beforeunload', avantDepart) }
  }, [modifie])

  function abandonnerSiConfirme() {
    return !modifie || window.confirm('Abandonner les modifications non enregistrées ?')
  }

  function choisirOnglet(slug) {
    if (edition && slug !== edition.slug) {
      if (!abandonnerSiConfirme()) return
      setEdition(null)
    }
    setSucces(null)
    setActif(slug)
  }

  function commencerEdition(section) {
    setSucces(null); setErreur(null)
    setActif(section.slug)   // après l'enregistrement, on reste sur cet onglet
    setEdition({ slug: section.slug, brouillon: { titre: section.titre, blocs: copier(section.blocs) } })
  }

  function annulerEdition() {
    if (!abandonnerSiConfirme()) return
    setEdition(null)
  }

  async function enregistrer() {
    const titre = edition.brouillon.titre.trim()
    if (!titre) { setErreur("Le titre de l'onglet ne peut pas être vide."); return }
    setOccupe(true); setErreur(null)
    try {
      const ligne = await enregistrerSectionCrAg(edition.slug, { titre, blocs: nettoyerBlocs(edition.brouillon.blocs) })
      setSections(prev => preparerSections(prev.map(x => x.slug === ligne.slug ? ligne : x)))
      setEdition(null)
      setSucces('Modifications enregistrées. La version précédente est gardée dans l\'historique.')
    } catch {
      setErreur("L'enregistrement a échoué : rien n'a été modifié. Le brouillon est conservé, réessayez.")
    } finally {
      setOccupe(false)
    }
  }

  const trouvees = useMemo(() => new Set(sectionsTrouvees(sections, recherche)), [sections, recherche])
  const enRecherche = recherche.trim() !== ''
  // L'onglet affiché : celui choisi, sinon le premier — et pendant une recherche,
  // le premier qui contient les mots si celui choisi n'en contient pas.
  const courante = useMemo(() => {
    if (enCours) return enCours
    const choisie = sections.find(x => x.slug === actif) ?? sections[0]
    if (!enRecherche || !choisie || trouvees.has(choisie.slug)) return choisie
    return sections.find(x => trouvees.has(x.slug)) ?? choisie
  }, [sections, actif, enRecherche, trouvees, enCours])
  const etatAu = sections.map(x => x.etat_au).filter(Boolean).sort().at(-1)

  return (
    <div style={{ maxWidth: 980 }}>
      <h1 style={{ fontSize: 22, fontWeight: 600, marginBottom: 4 }}>Comptes rendus d'AG</h1>
      <div style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 16 }}>
        Les règles en vigueur dans le groupe, par thème, tirées des comptes rendus d'AG de 09/2018 à 11/2026.
        {etatAu && <> État au {formatDate(etatAu)}.</>} Réservé aux associés.
        {ecriture && ' Vous pouvez modifier chaque onglet.'}
      </div>

      {erreur && (
        <div style={{ fontSize: 13, color: 'var(--color-danger)', background: 'var(--color-danger-light)', borderRadius: 8, padding: '10px 14px', marginBottom: 16 }}>
          {erreur}
        </div>
      )}
      {succes && (
        <div style={{ fontSize: 13, color: 'var(--color-success)', background: 'var(--color-success-light)', borderRadius: 8, padding: '10px 14px', marginBottom: 16 }}>
          {succes}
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
                onClick={() => choisirOnglet(x.slug)}
                style={onglet(courante?.slug === x.slug, enRecherche && !trouvees.has(x.slug))}
              >
                {x.titre}
              </button>
            ))}
          </div>

          {courante && (
            <div role="tabpanel" style={s.carte}>
              {edition ? (
                <EditeurSection
                  slug={edition.slug}
                  brouillon={edition.brouillon}
                  onChange={(brouillon) => setEdition(e => ({ ...e, brouillon }))}
                  onEnregistrer={enregistrer}
                  onAnnuler={annulerEdition}
                  occupe={occupe}
                  modifie={modifie}
                />
              ) : (
                <>
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, margin: '0 0 12px' }}>
                    <h2 style={{ fontSize: 18, fontWeight: 600, margin: 0, flex: 1 }}>{courante.titre}</h2>
                    {ecriture && (
                      <button type="button" onClick={() => commencerEdition(courante)} style={{
                        padding: '6px 12px', fontSize: 12, border: '0.5px solid var(--color-border)', cursor: 'pointer',
                        borderRadius: 'var(--radius-md)', background: 'var(--color-surface)', color: 'var(--color-text-secondary)',
                      }}>
                        Modifier
                      </button>
                    )}
                  </div>
                  {courante.blocs.map((b, i) => <Bloc key={i} bloc={b} />)}
                </>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}
