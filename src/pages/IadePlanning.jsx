// ============================================================
// IadePlanning — « Planning IADE », le même écran pour les agents IADE et les
// associés MAR : mêmes données, mêmes droits (lecture seule).
//
// La source est le fichier Excel du planning, republié chaque nuit depuis le
// mini PC (cf. IADE.md § « Planning IADE » et Projects/outils-planning). Le miroir
// `iade_planning` n'est jamais écrit d'ici.
//
// Depuis le 2026-09-16, la gestion IADE MODIFIE pourtant une case ici même (poste,
// horaires) : la modification vit dans sa propre table, `iade_planning_modifs`, se
// superpose au miroir à l'affichage, et la chaîne du mini PC la reporte dans le
// fichier Dropbox dans le quart d'heure — avec un commentaire sur la case. L'agent
// concerné est prévenu par e-mail à l'enregistrement. Il n'y a donc toujours qu'une
// vérité : la modification l'emporte sur le fichier, et le fichier la reprend.
// Les cases s'éditent en brouillon puis s'enregistrent d'un bloc, pour qu'un agent
// dont trois jours changent reçoive UN e-mail, pas trois.
//
// La colonne « Créneaux en moins » N'EST PAS MONTRÉE AUX IADE (décision de Mehdi
// le 2026-09-03) : les salles qui ne tournent pas sont une donnée d'organisation du
// cabinet, pas le planning d'un salarié. Le masquage ici n'est que le confort de
// lecture — ce qui protège vraiment, c'est la RLS de `iade_creneaux_fermes`, qui ne
// laisse plus un compte IADE lire la table du tout. Un écran ne cache rien : l'API
// REST répondrait quand même. Même règle sur Dropbox : le fichier des IADE est
// généré SANS cette colonne (`convertir_mois.py --sans-creneaux`).
//
// DEUX exceptions, ajoutées par-dessus le fichier et signalées comme telles : la
// colonne des remplaçants (noms validés dans l'onglet « Rempla ») et celle des
// créneaux en moins (onglet « Créneaux »). Elles vivent dans leurs propres tables,
// que la republication nocturne ne touche pas — sans quoi un remplaçant saisi le
// soir aurait disparu le lendemain matin. La chaîne de 5 h fait le trajet inverse :
// elle les recopie dans le fichier Excel publié sur Dropbox, pour que les deux
// supports disent la même chose.
// ============================================================
import { Fragment, useEffect, useMemo, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import {
  chargerMois, chargerDerniereMaj, chargerModifsPeriode, enregistrerModifs, annulerModifs, notifierPlanning,
} from '../utils/iadePlanningApi'
import CaseEditeur from '../components/iade/CaseEditeur'
import HeuresSupCase from '../components/iade/HeuresSupCase'
import { chargerHeuresSupPeriode } from '../utils/iadeHeuresSupApi'
import { chargerAgentsIade } from '../utils/iadeCongesApi'
import { chargerAbonnementIade } from '../utils/iadeAgendaApi'
import { suggererColonne } from '../utils/iadeAgenda'
import { chargerRemplacantsPourvus } from '../utils/iadeRemplaApi'
import { chargerCreneauxPeriode } from '../utils/iadeCreneauxApi'
import {
  indexerParJour as indexerCreneaux, resume as resumeCreneau, bilanBlocB, segmentsBilanB,
} from '../utils/iadeCreneaux'
import {
  POSTES, COULEUR_CONGE, COULEUR_HS, COULEUR_VACANCES,
  couleurPoste, decrire, bornesDuMois, colonnesDuMois, indexerParJour, moitiesCase,
  semaineISO, natureNote, libelleNote, appliquerModifs, rotationDeLaSemaine, memeCase, resumeCase, superposerHeuresSup,
} from '../utils/iadePlanning'
import { moisAnneeFR } from '../utils/calendrier'

// Encre sombre imposée sur les fonds jaunes : ils ne changent pas avec le thème,
// le texte ne doit pas changer non plus.
const ENCRE_SUR_JAUNE = '#2C2C2A'

// Date du jour en heure locale : construire l'ISO depuis les champs locaux
// évite qu'un fuseau décale « aujourd'hui » d'une journée.
function isoAujourdHui() {
  const d = new Date()
  const p = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

const cleCase = (jour, iade) => `${jour}|${iade}`
const joli = (nom) => nom.charAt(0).toUpperCase() + nom.slice(1).toLowerCase()
const lister = (l) => l.length <= 1 ? (l[0] ?? '') : `${l.slice(0, -1).join(', ')} et ${l[l.length - 1]}`
const extraire = (c) => ({ kind: c?.kind, matin: c?.matin ?? null, apres_midi: c?.apres_midi ?? null, poste: c?.poste ?? null })

// Ce qu'on dit à la gestion après l'enregistrement. Des faits, pas des espoirs :
// qui a reçu l'e-mail, pour quelle colonne personne n'a pu être prévenu, et ce
// qu'il lui reste à faire elle-même dans ce cas.
function messageBilan(entrees, bilans) {
  const colonnes = [...new Set(entrees.map(e => joli(e.iade)))]
  const prevenus = [...new Set(bilans.flatMap(b => b.prevenus))]
  const sansCompte = [...new Set(bilans.flatMap(b => b.sansCompte))]
  const sansEnvoi = [...new Set(bilans.flatMap(b => (b.ok ? b.sansEnvoi : [])))]
  const echec = bilans.some(b => !b.ok)
  const parts = [`${entrees.length} case(s) enregistrée(s).`]
  if (prevenus.length > 0) {
    parts.push(`${lister(prevenus)} ${prevenus.length > 1 ? 'ont' : 'a'} été prévenu(e)${prevenus.length > 1 ? 's' : ''} par e-mail.`)
  }
  if (sansCompte.length > 0) {
    parts.push(`Aucun compte IADE ne correspond à la colonne ${lister(sansCompte.map(c => `« ${c} »`))} : prévenez cette personne vous-même.`)
  }
  if (sansEnvoi.length > 0) {
    parts.push(`L'e-mail à ${lister(sansEnvoi)} n'est pas parti : prévenez-le vous-même.`)
  }
  if (echec) {
    const restants = colonnes.filter(c => !prevenus.includes(c))
    if (restants.length > 0) parts.push(`Les e-mails n'ont pas pu partir : prévenez ${lister(restants)} vous-même.`)
  }
  parts.push('Le fichier Dropbox est mis à jour dans le quart d\'heure.')
  return parts.join(' ')
}

// Vrai sous 700 px, le même seuil que la vue IADE sur smartphone d'index.css.
// Il faut le connaître en JS et pas seulement en CSS : sur un téléphone on ne
// montre qu'UNE colonne d'IADE, ce qui change ce qu'on rend, pas sa mise en forme.
function useEcranTelephone() {
  const [petit, setPetit] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false
    return window.matchMedia('(max-width: 700px)').matches
  })
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    const mq = window.matchMedia('(max-width: 700px)')
    const suivre = (e) => setPetit(e.matches)
    mq.addEventListener('change', suivre)
    return () => mq.removeEventListener('change', suivre)
  }, [])
  return petit
}

// Plein écran du NAVIGATEUR (barre d'adresse cachée) : un bonus là où il existe —
// Android et ordinateur. Safari sur iPhone ne l'accorde pas à une page web ; la vue
// plein écran de la page (position fixe par-dessus le menu) suffit alors à elle seule.
function entrerPleinEcranNavigateur() {
  const el = typeof document !== 'undefined' ? document.documentElement : null
  if (el?.requestFullscreen && !document.fullscreenElement) el.requestFullscreen().catch(() => {})
}
function quitterPleinEcranNavigateur() {
  if (typeof document !== 'undefined' && document.fullscreenElement && document.exitFullscreen) {
    document.exitFullscreen().catch(() => {})
  }
}

export default function IadePlanning() {
  const { profile } = useAuth()
  // Un compte IADE ne voit pas les créneaux en moins. Par défaut on ne les montre
  // PAS : tant que le profil n'est pas chargé, mieux vaut une colonne qui apparaît
  // que des données qui s'affichent une seconde à qui ne doit pas les voir.
  // Exception : l'agent IA, qui saisit lui-même les créneaux (cf. supabase/agent_ia.sql).
  const voitCreneaux = profile ? (!profile.is_iade || profile.is_agent_ia === true) : false
  // Modifier une case : la gestion IADE (gestionnaire, faiseur de planning, admin) —
  // les mêmes que pour les remplaçants et les créneaux. La RLS le vérifie de son côté.
  const peutModifier = profile?.is_gestion_iade === true || profile?.is_faiseur === true || profile?.role === 'admin'
    || profile?.is_agent_ia === true

  const aujourdHui = isoAujourdHui()
  const [annee, setAnnee] = useState(() => Number(aujourdHui.slice(0, 4)))
  const [mois, setMois] = useState(() => Number(aujourdHui.slice(5, 7)))
  // Les données portent le mois qu'elles décrivent : « en chargement » et
  // « en erreur » s'en déduisent, plutôt que d'être remis à zéro à la main à
  // chaque changement de mois (deux états à garder d'accord, donc un à oublier).
  const [donnees, setDonnees] = useState({ annee: null, mois: null, cases: [], jours: [], rempla: [], creneaux: [], modifs: [], hs: [], agents: [] })
  const [maj, setMaj] = useState(null)
  const [echec, setEchec] = useState(null)
  // Cases modifiées mais pas encore enregistrées : clé jour|IADE →
  //   { type: 'modif', cas, avant, fichier } ou { type: 'retour', id }.
  const [brouillon, setBrouillon] = useState(() => new Map())
  const [edition, setEdition] = useState(null)          // { jour, iade } de la case ouverte
  // Heures sup (2026-10-07) : la case « Congé / HS » ouverte, et les cases dont on
  // vient de supprimer les heures — le miroir les porte encore jusqu'à la
  // republication du quart d'heure, il ne faut pas les réafficher entre-temps.
  const [editionHs, setEditionHs] = useState(null)      // { jour, iade }
  const [hsSupprimees, setHsSupprimees] = useState(() => new Set())
  const [enregistrement, setEnregistrement] = useState(false)
  const [succes, setSucces] = useState(null)
  const [erreurAction, setErreurAction] = useState(null)
  // Téléphone : la grille complète (8 IADE × 2 colonnes ≈ 1500 px) ne peut pas s'y
  // lire. `position: sticky` étant calculé sur le layout viewport, la colonne figée
  // part de l'écran dès qu'on pince pour zoomer — et à 11 px de texte, on zoome
  // forcément. On n'affiche donc qu'une colonne : la sienne par défaut, et plus rien
  // à faire glisser ni à zoomer.
  const estTelephone = useEcranTelephone()
  const [maColonne, setMaColonne] = useState(null)       // celle choisie dans « Mon agenda »
  const [colonneChoisie, setColonneChoisie] = useState(null)  // celle qu'il regarde, s'il en a changé
  // Bascule « Mon planning / Tous les IADE », sur téléphone seulement : la grille
  // complète y demande de faire glisser et de zoomer, mais c'est parfois ce qu'on
  // veut — savoir qui travaille. Elle ne sert à rien sur ordinateur, où la grille
  // est déjà entière.
  const [vueEquipe, setVueEquipe] = useState(false)
  // Vue plein écran (demande de Mehdi, 2026-12-15) : sur téléphone, le menu, le titre,
  // le texte et la légende mangeaient la moitié de l'écran — on ne voyait plus que
  // quelques jours du planning. Un bouton ne garde que la grille et la navigation.
  const [pleinEcran, setPleinEcran] = useState(false)

  function ouvrirPleinEcran() {
    setPleinEcran(true)
    entrerPleinEcranNavigateur()
  }
  function fermerPleinEcran() {
    setPleinEcran(false)
    quitterPleinEcranNavigateur()
  }

  // Sortie : Échap sur ordinateur ; sur Android, le geste « retour » quitte le plein
  // écran du navigateur — la vue se referme avec lui, sinon il faudrait sortir deux fois.
  // Quand l'éditeur d'une case est ouvert, Échap est à lui : il ne ferme que l'éditeur.
  const fenetreOuverte = edition !== null || editionHs !== null
  useEffect(() => {
    if (!pleinEcran || fenetreOuverte) return
    const surTouche = (e) => {
      if (e.key === 'Escape') { setPleinEcran(false); quitterPleinEcranNavigateur() }
    }
    window.addEventListener('keydown', surTouche)
    return () => window.removeEventListener('keydown', surTouche)
  }, [pleinEcran, fenetreOuverte])
  useEffect(() => {
    if (!pleinEcran) return
    const surSortieNavigateur = () => { if (!document.fullscreenElement) setPleinEcran(false) }
    document.addEventListener('fullscreenchange', surSortieNavigateur)
    return () => document.removeEventListener('fullscreenchange', surSortieNavigateur)
  }, [pleinEcran])

  useEffect(() => {
    let vivant = true
    const { debut, fin } = bornesDuMois(annee, mois)
    Promise.all([
      chargerMois(annee, mois), chargerDerniereMaj(),
      chargerRemplacantsPourvus(debut, fin),
      // Requête inutile pour un IADE : la RLS ne lui rendrait rien de toute façon.
      voitCreneaux ? chargerCreneauxPeriode(debut, fin) : Promise.resolve([]),
      chargerModifsPeriode(debut, fin),
      // Heures sup et comptes : seulement pour la gestion, qui seule les édite.
      // Un agent n'a le droit de lire que les siennes — la grille resterait à moitié vraie.
      peutModifier ? chargerHeuresSupPeriode(debut, fin) : Promise.resolve([]),
      peutModifier ? chargerAgentsIade() : Promise.resolve([]),
    ])
      .then(([d, m, r, c, md, hs, ag]) => {
        if (!vivant) return
        setDonnees({ annee, mois, ...d, rempla: r, creneaux: c, modifs: md, hs, agents: ag })
        setMaj(m)
      })
      .catch(e => {
        if (vivant) setEchec({ annee, mois, message: e.message || 'Chargement impossible.' })
      })
    return () => { vivant = false }
  }, [annee, mois, voitCreneaux, peutModifier])

  // La colonne que l'agent a déjà désignée dans « Mon agenda » (iade_agenda.colonne) :
  // c'est la réponse sûre, puisque c'est lui qui l'a cliquée. Un compte de gestion n'a
  // pas de ligne — la RLS rend null — et on retombe sur le rapprochement par le nom.
  useEffect(() => {
    const userId = profile?.id
    if (!userId || !estTelephone) return
    let vivant = true
    chargerAbonnementIade(userId)
      .then(a => { if (vivant) setMaColonne(a?.colonne ?? null) })
      .catch(() => { if (vivant) setMaColonne(null) })
    return () => { vivant = false }
  }, [profile?.id, estTelephone])

  const aJour = donnees.annee === annee && donnees.mois === mois
  const erreur = echec && echec.annee === annee && echec.mois === mois ? echec.message : null
  const chargement = !aJour && !erreur

  // Le mois précédent ne doit pas rester affiché pendant le chargement du suivant.
  // `casesBase` = ce que la base dit (miroir + modifications enregistrées) ;
  // `cases` = la même chose, avec le brouillon par-dessus — ce qu'on affiche.
  // Pour la gestion, les heures sup de la base se posent par-dessus la note du
  // miroir : la case dit tout de suite ce que la synthèse comptable lira.
  const casesBase = useMemo(() => {
    if (!aJour) return []
    const avecModifs = appliquerModifs(donnees.cases, donnees.modifs)
    return peutModifier ? superposerHeuresSup(avecModifs, donnees.hs, donnees.agents, hsSupprimees) : avecModifs
  }, [aJour, donnees.cases, donnees.modifs, donnees.hs, donnees.agents, hsSupprimees, peutModifier])
  const cases = useMemo(() => {
    if (brouillon.size === 0) return casesBase
    return casesBase.map(c => {
      const b = brouillon.get(cleCase(c.jour, c.iade))
      if (!b) return c
      if (b.type === 'retour') {
        const f = c.modif?.fichier ?? {}
        return { ...c, kind: undefined, matin: f.matin ?? null, apres_midi: f.apres_midi ?? null, poste: f.poste ?? null, brouillon: b }
      }
      return { ...c, ...b.cas, brouillon: b }
    })
  }, [casesBase, brouillon])
  const jours = useMemo(() => (aJour ? donnees.jours : []), [aJour, donnees.jours])
  const colonnes = useMemo(() => colonnesDuMois(cases), [cases])
  const index = useMemo(() => indexerParJour(cases, jours), [cases, jours])
  const indexBase = useMemo(() => indexerParJour(casesBase, jours), [casesBase, jours])
  const joursTries = useMemo(() => [...index.keys()].sort(), [index])

  // Sur téléphone : une seule colonne. Celle qu'il a choisie à l'écran, sinon la
  // sienne (« Mon agenda », puis rapprochement par le nom du compte), sinon la
  // première du mois — mieux vaut la grille de quelqu'un que rien du tout. Le
  // repli vérifie que la colonne existe encore ce mois-ci : un agent peut partir.
  const colonneAffichee = useMemo(() => {
    if (colonnes.length === 0) return null
    const candidates = [colonneChoisie, maColonne, suggererColonne(profile?.nom_complet, colonnes)]
    return candidates.find(c => c && colonnes.includes(c)) ?? colonnes[0]
  }, [colonnes, colonneChoisie, maColonne, profile?.nom_complet])

  // La grille entière : toujours sur ordinateur, sur téléphone quand il l'a demandée.
  const vueComplete = !estTelephone || vueEquipe
  const colonnesVues = useMemo(
    () => (vueComplete || !colonneAffichee ? colonnes : [colonneAffichee]),
    [vueComplete, colonneAffichee, colonnes]
  )
  // Remplaçants et créneaux en moins sont des colonnes d'organisation : en vue « ma
  // colonne » elles repousseraient la grille hors de l'écran, ce qu'on cherche à fuir.
  // En vue équipe elles reviennent : on a déjà accepté de faire glisser.
  const montreRempla = vueComplete
  const montreCreneaux = voitCreneaux && vueComplete
  const colonnesDeQueue = (montreRempla ? 1 : 0) + (montreCreneaux ? 1 : 0)

  // ── Édition d'une case ──────────────────────────────────────────────────
  const caseBaseEnEdition = edition ? (indexBase.get(edition.jour)?.cases.get(edition.iade) ?? null) : null

  // « Appliquer » dans l'éditeur : la case va au brouillon. Une case remise telle
  // qu'elle est en base n'est pas une modification — elle sort du brouillon.
  function appliquerBrouillon(cas) {
    if (!edition || !cas) return
    const { jour, iade } = edition
    const cle = cleCase(jour, iade)
    setBrouillon(prev => {
      const suivant = new Map(prev)
      if (caseBaseEnEdition && memeCase(cas, caseBaseEnEdition)) suivant.delete(cle)
      else suivant.set(cle, { type: 'modif', jour, iade, cas, avant: extraire(caseBaseEnEdition), fichier: extraire(caseBaseEnEdition) })
      return suivant
    })
    setEdition(null)
  }

  // « Revenir au fichier » : la modification enregistrée sera annulée.
  function revenirFichier() {
    if (!edition) return
    const modif = caseBaseEnEdition?.modif
    if (!modif || modif.retour) { setEdition(null); return }
    const { jour, iade } = edition
    setBrouillon(prev => new Map(prev).set(cleCase(jour, iade), { type: 'retour', jour, iade, id: modif.id }))
    setEdition(null)
  }

  async function enregistrer() {
    const entrees = [...brouillon.values()]
    if (entrees.length === 0) return
    const modifs = entrees.filter(b => b.type === 'modif')
    const retours = entrees.filter(b => b.type === 'retour')
    setEnregistrement(true); setSucces(null); setErreurAction(null)
    try {
      const { lot } = await enregistrerModifs(modifs.map(b => ({
        jour: b.jour, iade: b.iade, ...b.cas, avant: b.avant, fichier: b.fichier,
      })))
      const annulees = await annulerModifs(retours.map(b => b.id))
      const bilans = []
      if (lot) bilans.push(await notifierPlanning({ type: 'planning_modif', lot }))
      if (annulees.length > 0) bilans.push(await notifierPlanning({ type: 'planning_retour', ids: annulees.map(a => a.id) }))
      setSucces(messageBilan(entrees, bilans))
      setBrouillon(new Map())
      const { debut, fin } = bornesDuMois(annee, mois)
      const md = await chargerModifsPeriode(debut, fin)
      setDonnees(d => (d.annee === annee && d.mois === mois ? { ...d, modifs: md } : d))
    } catch (e) {
      setErreurAction(`Enregistrement incomplet : ${e.message || 'erreur inconnue'}. Rechargez la page pour voir ce qui a été pris en compte.`)
    } finally {
      setEnregistrement(false)
    }
  }
  const colonnesBrouillon = [...new Set([...brouillon.values()].map(b => joli(b.iade)))]

  // Heures sup enregistrées depuis la case : on relit celles du mois, et une
  // suppression masque la note que le miroir porte encore.
  async function heuresSupFaites(message, geste) {
    const ouverte = editionHs
    setEditionHs(null)
    setSucces(message); setErreurAction(null)
    if (geste === 'suppression' && ouverte) {
      setHsSupprimees(prev => new Set(prev).add(cleCase(ouverte.jour, ouverte.iade)))
    }
    try {
      const { debut, fin } = bornesDuMois(annee, mois)
      const hs = await chargerHeuresSupPeriode(debut, fin)
      setDonnees(d => (d.annee === annee && d.mois === mois ? { ...d, hs } : d))
    } catch {
      setErreurAction('Heures sup enregistrées, mais la grille n\'a pas pu être relue : rechargez la page.')
    }
  }

  // Remplaçants saisis dans le dashboard : jour → noms. Ceux que le fichier Excel
  // porte déjà ne sont pas répétés (comparaison insensible à la casse et aux
  // espaces) — la même personne ne doit pas apparaître deux fois sur une ligne.
  // Salles qui ne tournent pas, saisies dans l'onglet « Créneaux ».
  const creneauxParJour = useMemo(
    () => indexerCreneaux(aJour ? donnees.creneaux : []),
    [aJour, donnees.creneaux]
  )

  const remplaDashboard = useMemo(() => {
    const index = new Map()
    for (const r of (aJour ? donnees.rempla : [])) {
      if (!r.nom) continue
      if (!index.has(r.jour)) index.set(r.jour, [])
      index.get(r.jour).push(r.nom)
    }
    return index
  }, [aJour, donnees.rempla])

  function naviguer(pas) {
    const m = mois + pas
    if (m < 1) { setAnnee(annee - 1); setMois(12) }
    else if (m > 12) { setAnnee(annee + 1); setMois(1) }
    else setMois(m)
  }

  const carte = {
    background: 'var(--color-surface)',
    border: '0.5px solid var(--color-border)',
    borderRadius: 'var(--radius-md)',
    padding: 16,
  }
  // En plein écran, les flèches du mois sont faites pour le pouce : on y change de
  // mois sans sortir de la vue.
  const boutonNav = pleinEcran
    ? {
        padding: '8px 16px', fontSize: 18, lineHeight: 1, borderRadius: 'var(--radius-md)',
        border: '0.5px solid var(--color-border)', background: 'var(--color-surface)',
        color: 'var(--color-text)', cursor: 'pointer',
      }
    : {
        padding: '4px 10px', fontSize: 12, borderRadius: 'var(--radius-md)',
        border: '0.5px solid var(--color-border)', background: 'var(--color-bg)',
        color: 'var(--color-text)', cursor: 'pointer',
      }
  // Plein écran sur UNE colonne (« Mon planning ») : la colonne s'étire sur toute la
  // largeur, il y a la place d'écrire plus gros. En vue équipe, on garde la taille
  // compacte — la grille est déjà trop large pour l'écran.
  const grand = pleinEcran && !vueComplete
  // Un peu plus étroit qu'avant : chaque IADE occupe maintenant deux colonnes,
  // il faut bien les loger sans que le mois parte trop loin sur la droite.
  const cellule = {
    border: '0.5px solid var(--color-border)', padding: '0 2px',
    minWidth: 98, height: grand ? 44 : 36, textAlign: 'center', fontSize: grand ? 14 : 11,
  }

  const enTete = {
    ...cellule, position: 'sticky', top: 0, zIndex: 2, height: 30,
    background: 'var(--color-bg)', fontWeight: 600, color: 'var(--color-text)',
  }
  // Deuxième ligne d'en-tête, collée sous la première (30 px plus bas).
  const sousEnTete = {
    ...enTete, top: 30, height: 20, minWidth: 0,
    fontSize: 10, fontWeight: 600, color: 'var(--color-text-secondary)',
  }
  // La colonne « Congé / HS » porte les couleurs du fichier jusque dans son
  // en-tête : on la repère avant même qu'elle soit remplie.
  const enTeteNote = { ...sousEnTete, background: COULEUR_HS, color: '#7A4A0B' }

  // Colonne « Jour » figée à gauche : avec 7-8 IADE à deux colonnes chacun, le mois part
  // loin sur la droite et l'agent qui allait chercher SA colonne perdait la date de vue —
  // la ligne ne disait plus quel jour elle était. Le `boxShadow` redessine le séparateur
  // vertical : en `border-collapse: collapse`, la bordure partagée est peinte par la
  // colonne voisine, qui l'emporte avec elle quand elle défile. Il est à 1 px et non
  // 0,5 px comme `cellule.border` : un inset sous-pixel disparaît à certains zooms.
  const colonneFigee = {
    position: 'sticky', left: 0, zIndex: 1,
    boxShadow: 'inset -1px 0 0 var(--color-border)',
  }

  // Couleurs de la case « Congé / HS ». Congé en rouge plein, heures sup sur le
  // beige — exactement le fichier Excel, pour qu'on lise les deux pareil.
  const celluleNote = (nature) => ({
    ...cellule, minWidth: 62, fontWeight: 700, letterSpacing: '0.02em',
    background: nature === 'conge' ? COULEUR_CONGE : nature === 'hs' ? COULEUR_HS : 'transparent',
    color: nature === 'conge' ? '#fff' : nature === 'hs' ? '#7A4A0B' : 'var(--color-text-tertiary)',
  })

  // Numéro de semaine ISO, posé dans la case du lundi. Le fichier Excel se lit
  // par semaine (« la S38 ») et les échanges de garde se disent comme ça : le
  // numéro évite de recompter les lundis à chaque fois.
  const badgeSemaine = (surJaune) => ({
    fontSize: 9, fontWeight: 700, letterSpacing: '0.02em',
    padding: '0 4px', borderRadius: 3, whiteSpace: 'nowrap',
    border: '0.5px solid var(--color-border)',
    color: surJaune ? ENCRE_SUR_JAUNE : 'var(--color-text-tertiary)',
  })

  // Semaine de rotation (« Sem 4 ») : discrète quand tout va bien, rouge quand le
  // contrôle de rotation signale un saut ou un doublon.
  const pastilleSem = (alerte) => ({
    display: 'inline-block', fontSize: 10, fontWeight: 700, padding: '1px 8px', borderRadius: 10,
    whiteSpace: 'nowrap', cursor: 'default',
    background: alerte ? COULEUR_CONGE : 'var(--color-bg)',
    color: alerte ? '#fff' : 'var(--color-text-secondary)',
    border: alerte ? 'none' : '0.5px solid var(--color-border)',
  })

  const vide = !chargement && !erreur && joursTries.length === 0

  // Plein écran : la page passe PAR-DESSUS tout le reste (menu, bandeau du haut sur
  // téléphone) en position fixe, et la grille prend toute la hauteur qui reste au
  // lieu de ses 70 % habituels. zIndex 40 : sous les fenêtres d'édition (50), qui
  // sont rendues dans cette même page et doivent rester au-dessus de la grille.
  const racine = pleinEcran
    ? {
        position: 'fixed', inset: 0, zIndex: 40, height: '100dvh', boxSizing: 'border-box',
        display: 'flex', flexDirection: 'column', gap: 8,
        padding: estTelephone ? '8px 6px' : 12, background: 'var(--color-bg)',
      }
    : { display: 'flex', flexDirection: 'column', gap: 16 }

  return (
    <div style={racine}>
      {!pleinEcran && (
      <div>
        <h1 style={{ fontSize: 20, fontWeight: 600, color: 'var(--color-text)', margin: 0 }}>
          Planning IADE
        </h1>
        <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginTop: 6, lineHeight: 1.5 }}>
          {peutModifier ? (
            <>Le planning de l'équipe IADE, repris du fichier du planning. <strong>Cliquez une case</strong> pour
            changer le poste ou les horaires : l'agent est prévenu par e-mail à l'enregistrement, et le
            fichier Dropbox est mis à jour dans le quart d'heure. La case <strong>Congé / HS</strong> s'ouvre
            pour ajouter, changer ou supprimer les heures sup du jour ; c'est ce que lit la synthèse comptable.</>
          ) : (
            <>Le planning de l'équipe IADE, en lecture seule. Il reprend le fichier du planning ; une case
            cerclée a été modifiée par la gestion, qui vous en a prévenu(e) par e-mail.</>
          )}
          {maj?.genere_le && (
            <> {' '}À jour au <strong>{new Date(maj.genere_le).toLocaleString('fr-FR', {
              day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
            })}</strong>.</>
          )}
        </p>
      </div>
      )}

      {/* La ligne passe à la ligne plutôt que de déborder : un associé sur téléphone
          garde sa barre latérale, la page n'a alors que ~150 px de large, et le bouton
          « Plein écran » finissait hors de l'écran, à aller chercher en faisant glisser.
          « ‹ mois › » reste d'un bloc ; le bouton descend dessous s'il ne tient pas. */}
      <div style={{ display: 'flex', alignItems: 'center', flexWrap: pleinEcran ? 'nowrap' : 'wrap', gap: pleinEcran ? 6 : 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: pleinEcran ? 6 : 10, minWidth: 0, flex: pleinEcran ? 1 : '0 1 auto' }}>
          <button style={{ ...boutonNav, flexShrink: 0 }} onClick={() => naviguer(-1)} aria-label="Mois précédent">‹</button>
          <span style={{
            fontSize: pleinEcran ? 15 : 14, fontWeight: 600, color: 'var(--color-text)',
            minWidth: pleinEcran || estTelephone ? 0 : 150, flex: pleinEcran ? 1 : undefined, textAlign: 'center',
          }}>
            {moisAnneeFR(new Date(Date.UTC(annee, mois - 1, 1)))}
            {chargement && pleinEcran && <span style={{ fontWeight: 400, fontSize: 12, color: 'var(--color-text-secondary)' }}> · chargement…</span>}
          </span>
          <button style={{ ...boutonNav, flexShrink: 0 }} onClick={() => naviguer(1)} aria-label="Mois suivant">›</button>
        </div>
        {chargement && !pleinEcran && <span style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>chargement…</span>}
        {/* Un seul bouton pour entrer, le même endroit pour sortir. */}
        {pleinEcran ? (
          <button onClick={fermerPleinEcran} aria-label="Quitter le plein écran"
                  style={{ ...boutonNav, marginLeft: 4, fontWeight: 600, flexShrink: 0 }}>
            ✕
          </button>
        ) : (
          <button onClick={ouvrirPleinEcran}
                  style={{
                    ...boutonNav, marginLeft: 'auto', padding: '6px 12px', fontSize: 13, fontWeight: 600,
                    background: 'var(--color-primary)', border: '0.5px solid var(--color-primary)', color: '#fff',
                    flexShrink: 0, whiteSpace: 'nowrap',
                  }}>
            Plein écran
          </button>
        )}
      </div>

      {/* Téléphone : « Mon planning » (une colonne, rien à zoomer) ou « Tous les
          IADE » (la grille entière, qu'on fait glisser). Absente sur ordinateur, où
          la grille est déjà complète. */}
      {/* En plein écran, la bascule et le sélecteur tiennent sur UNE ligne : chaque
          ligne gagnée, c'est un jour de plus à l'écran. Hors plein écran, `contents`
          laisse la mise en page d'avant intacte. */}
      <div style={pleinEcran ? { display: 'flex', alignItems: 'center', gap: 6 } : { display: 'contents' }}>
      {estTelephone && colonnes.length > 1 && (
        <div style={{
          display: 'flex', alignSelf: 'flex-start', flexShrink: 0,
          border: '0.5px solid var(--color-border)', borderRadius: 'var(--radius-md)',
          overflow: 'hidden',
        }}>
          {[[false, 'Mon planning'], [true, 'Tous les IADE']].map(([valeur, libelle]) => (
            <button key={libelle} onClick={() => setVueEquipe(valeur)}
                    aria-pressed={vueEquipe === valeur}
                    style={{
                      padding: pleinEcran ? '8px 10px' : '8px 14px', fontSize: 13, border: 'none', cursor: 'pointer',
                      fontWeight: vueEquipe === valeur ? 600 : 400,
                      background: vueEquipe === valeur ? 'var(--color-primary)' : 'var(--color-surface)',
                      color: vueEquipe === valeur ? '#fff' : 'var(--color-text-secondary)',
                    }}>
              {libelle}
            </button>
          ))}
        </div>
      )}

      {estTelephone && vueEquipe && !pleinEcran && (
        <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', margin: 0, lineHeight: 1.5 }}>
          Faites glisser la grille vers la droite pour parcourir l'équipe. La colonne des
          dates reste à gauche. Pour lire votre seule colonne sans rien faire glisser,
          revenez sur <strong>Mon planning</strong>.
        </p>
      )}

      {/* Téléphone, vue « Mon planning » : de qui on regarde le planning. La sienne est
          présélectionnée, le sélecteur ne sert qu'à aller voir un collègue. Le 16 px
          d'index.css sur les `select` de `.iade-shell` évite le zoom automatique d'iOS. */}
      {estTelephone && !vueEquipe && colonnes.length > 1 && (
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--color-text-secondary)', flex: pleinEcran ? 1 : undefined, minWidth: 0 }}>
          {!pleinEcran && 'Planning de'}
          <select aria-label="Planning de" value={colonneAffichee ?? ''} onChange={e => setColonneChoisie(e.target.value)}
                  style={{
                    flex: 1, minWidth: 0, padding: '8px 10px', borderRadius: 'var(--radius-md)',
                    border: '0.5px solid var(--color-border)', background: 'var(--color-surface)',
                    color: 'var(--color-text)', fontWeight: 600,
                  }}>
            {colonnes.map(nom => (
              <option key={nom} value={nom}>
                {joli(nom)}{nom === maColonne ? ' — moi' : ''}
              </option>
            ))}
          </select>
        </label>
      )}
      </div>

      {erreur && (
        <div style={{ ...carte, borderColor: COULEUR_CONGE, color: COULEUR_CONGE, fontSize: 13 }}>
          {erreur}
        </div>
      )}
      {erreurAction && <div style={{ fontSize: 13, color: 'var(--color-danger)', background: 'var(--color-danger-light)', borderRadius: 8, padding: '10px 14px' }}>{erreurAction}</div>}
      {succes && <div style={{ fontSize: 13, color: 'var(--color-success)', background: 'var(--color-success-light)', borderRadius: 8, padding: '10px 14px' }}>{succes}</div>}

      {/* ── Brouillon : les cases modifiées partent d'un bloc, un e-mail par agent ── */}
      {brouillon.size > 0 && (
        <div style={{ ...carte, borderColor: 'var(--color-primary)', display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 13, color: 'var(--color-text)', flex: 1, minWidth: 220 }}>
            <strong>{brouillon.size} case(s) modifiée(s)</strong>, pas encore enregistrée(s).
            {' '}À l'enregistrement, {lister(colonnesBrouillon)} {colonnesBrouillon.length > 1 ? 'seront prévenus' : 'sera prévenu(e)'} par e-mail.
          </span>
          <button style={{ ...boutonNav, background: 'var(--color-primary)', color: '#fff', borderColor: 'var(--color-primary)', fontWeight: 600 }}
                  disabled={enregistrement} onClick={enregistrer}>
            {enregistrement ? 'Enregistrement…' : 'Enregistrer et prévenir'}
          </button>
          <button style={boutonNav} disabled={enregistrement} onClick={() => setBrouillon(new Map())}>Tout annuler</button>
        </div>
      )}

      {vide && (
        <div style={{ ...carte, fontSize: 13, color: 'var(--color-text-secondary)' }}>
          Aucun planning publié pour ce mois. S'il devrait y en avoir un, c'est que la
          publication nocturne n'est pas passée — le fichier, lui, reste consultable sur Dropbox.
        </div>
      )}

      {/* ── Grille du mois : la vue d'ensemble, comme dans le fichier ──
           Hauteur en `dvh` et non `vh` : sur un téléphone, `vh` ignore la barre d'URL,
           donc la zone de défilement de la grille dépassait la hauteur réellement
           visible et on se retrouvait avec deux défilements verticaux imbriqués. Le
           `.iade-shell` est déjà en `100dvh` pour la même raison (cf. index.css). */}
      {joursTries.length > 0 && (
        <div style={pleinEcran
          // En plein écran, la grille prend toute la hauteur restante (`minHeight: 0`
          // pour qu'un enfant flex accepte de défiler au lieu de pousser la page).
          ? { ...carte, padding: 0, overflow: 'auto', flex: 1, minHeight: 0 }
          : { ...carte, padding: 0, overflow: 'auto', maxHeight: '70dvh' }}>
          <table style={{ borderCollapse: 'collapse', width: '100%' }}>
            {/* En-tête sur deux lignes, comme le fichier : le nom de l'IADE
                coiffe SA colonne d'horaires ET sa colonne « Congé / HS ». */}
            <thead>
              <tr>
                {/* Seule cellule collante sur les deux axes : elle doit passer devant
                    les en-têtes qui défilent (2) ET devant la colonne figée (1), d'où le
                    zIndex 3 gardé après le spread. */}
                <th rowSpan={2} style={{ ...enTete, ...colonneFigee, minWidth: 116, textAlign: 'left', paddingLeft: 10, zIndex: 3 }}>Jour</th>
                {colonnesVues.map(nom => (
                  <th key={nom} colSpan={2} style={{ ...enTete, fontSize: 12 }}>{nom}</th>
                ))}
                {montreRempla && (
                  <th rowSpan={2} style={{ ...enTete, minWidth: 130 }}>Remplaçants</th>
                )}
                {montreCreneaux && (
                  <th rowSpan={2} style={{ ...enTete, minWidth: 140 }}>Créneaux en moins</th>
                )}
              </tr>
              <tr>
                {colonnesVues.map(nom => (
                  <Fragment key={nom}>
                    <th style={sousEnTete}>Horaires</th>
                    <th style={enTeteNote}>Congé / HS</th>
                  </Fragment>
                ))}
              </tr>
            </thead>
            <tbody>
              {joursTries.map((iso, i) => {
                const d = decrire(iso)
                const ligne = index.get(iso)
                const nouvelleSemaine = i > 0 && semaineISO(iso) !== semaineISO(joursTries[i - 1])
                // Le numéro se pose sur le lundi. Quand le mois commence en
                // milieu de semaine — ou qu'un lundi férié manque au fichier —
                // il se pose sur le premier jour affiché de cette semaine :
                // une semaine sans numéro obligerait à le recompter.
                const premierDeLaSemaine = i === 0 || nouvelleSemaine
                return (
                  <Fragment key={iso}>
                    {/* Ligne de rotation en tête de chaque semaine (la première du mois
                        aussi) : elle sépare les semaines, comme la ligne vide du fichier
                        Excel, et dit sous chaque IADE sa semaine de rotation. En rouge
                        quand le contrôle de convertir_mois.py a relevé une anomalie. */}
                    {premierDeLaSemaine && (() => {
                      const rotation = rotationDeLaSemaine(
                        index, joursTries.filter(j => semaineISO(j) === semaineISO(iso)), colonnesVues)
                      return (
                        <tr>
                          {/* Fond opaque obligatoire : la bande de rotation était
                              transparente, les pastilles des colonnes de droite
                              défileraient visiblement sous la colonne figée.
                              `--color-surface` est ce qu'elle laissait déjà voir (le
                              `carte`), donc l'apparence ne change pas d'un pixel. */}
                          <td style={{ ...colonneFigee, height: 20, padding: '0 10px', border: 'none',
                                       fontSize: 9, fontWeight: 700, background: 'var(--color-surface)',
                                       color: 'var(--color-text-tertiary)', letterSpacing: '0.04em', textAlign: 'left',
                                       paddingTop: i > 0 ? 8 : 2 }}>
                            ROTATION
                          </td>
                          {colonnesVues.map(nom => {
                            const { sem, alerte } = rotation.get(nom)
                            return (
                              <td key={nom} colSpan={2} style={{ border: 'none', padding: i > 0 ? '8px 2px 2px' : '2px', textAlign: 'center' }}>
                                {(sem || alerte) && (
                                  <span title={alerte ? `Rotation à vérifier : ${alerte}` : `Semaine de rotation de ${joli(nom)}`}
                                        style={pastilleSem(alerte)}>
                                    {sem ?? '?'}{alerte ? ' ⚠' : ''}
                                  </span>
                                )}
                              </td>
                            )
                          })}
                          {colonnesDeQueue > 0 && (
                            <td colSpan={colonnesDeQueue} style={{ border: 'none' }} />
                          )}
                        </tr>
                      )
                    })()}
                    <tr>
                    <td style={{
                      ...cellule, ...colonneFigee, textAlign: 'left', paddingLeft: 10, fontWeight: 600,
                      background: ligne.infos.vacances ? COULEUR_VACANCES : 'var(--color-bg)',
                      // Sur le jaune vif, l'encre reste sombre quel que soit le thème : en
                      // mode sombre, var(--color-text) est clair et devient illisible.
                      color: ligne.infos.vacances ? ENCRE_SUR_JAUNE : 'var(--color-text)',
                      // Un seul `boxShadow` par élément : le liseré du jour courant et le
                      // séparateur de la colonne figée cohabitent dans la même déclaration.
                      // Cette clé doit rester APRÈS `...colonneFigee`, sinon le liseré saute.
                      boxShadow: iso === aujourdHui
                        ? 'inset 3px 0 0 var(--color-primary), inset -1px 0 0 var(--color-border)'
                        : 'inset -1px 0 0 var(--color-border)',
                    }}>
                      <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                        <span>{d.court}</span>
                        {premierDeLaSemaine && (
                          <span title={`Semaine ${semaineISO(iso)}`} style={badgeSemaine(ligne.infos.vacances)}>
                            S{semaineISO(iso)}
                          </span>
                        )}
                      </span>
                    </td>
                    {colonnesVues.map(nom => {
                      const c = ligne.cases.get(nom)
                      const moities = moitiesCase(c)
                      const nature = natureNote(c?.note)
                      // Cerclage : brouillon en pointillé, modification enregistrée en
                      // plein, retour au fichier en attente de publication en ambre.
                      const marque = c?.brouillon
                        ? { outline: '2px dashed var(--color-primary)', outlineOffset: -2, titre: 'Modification pas encore enregistrée' }
                        : c?.modif?.retour
                          ? { boxShadow: 'inset 0 0 0 2px var(--color-amber)', titre: 'Retour au fichier — publication dans le quart d\'heure' }
                          : c?.modif
                            ? { boxShadow: 'inset 0 0 0 2px var(--color-primary)', titre: `Modifiée dans le dashboard le ${new Date(c.modif.maj_le).toLocaleDateString('fr-FR')} — le fichier dit : ${resumeCase(c.modif.fichier)}` }
                            : null
                      return (
                        <Fragment key={nom}>
                          {/* Horaires : le poste reste intact, même en congé —
                              c'est celui que le remplaçant vient couvrir.
                              Une journée coupée porte DEUX bandes de couleur, une
                              par demi-journée : le vendredi « CPRE le matin, Bloc B
                              l'après-midi » doit se lire d'un coup d'œil, comme
                              dans le fichier Excel qui peint deux cellules. */}
                          <td style={{
                                ...cellule, padding: 0,
                                cursor: peutModifier && c ? 'pointer' : 'default',
                                outline: marque?.outline, outlineOffset: marque?.outlineOffset, boxShadow: marque?.boxShadow,
                              }}
                              title={marque?.titre ?? (peutModifier && c ? 'Cliquer pour modifier' : undefined)}
                              onClick={peutModifier && c ? () => setEdition({ jour: iso, iade: nom }) : undefined}>
                            <div style={{
                              display: 'flex', flexDirection: 'column',
                              height: '100%', minHeight: 34,
                            }}>
                              {moities.map((m, k) => {
                                const fond = couleurPoste(m.poste)
                                return (
                                  <div key={k} style={{
                                    flex: 1, display: 'flex', alignItems: 'center',
                                    justifyContent: 'center', padding: '1px 3px',
                                    background: fond ?? 'transparent',
                                    color: fond ? '#fff' : 'var(--color-text-secondary)',
                                    fontWeight: fond ? 600 : 400,
                                  }}>
                                    {m.texte}
                                  </div>
                                )
                              })}
                            </div>
                          </td>
                          {/* Congé / HS : la gestion clique pour ajouter, changer ou
                              supprimer les heures sup du jour (HeuresSupCase). */}
                          <td style={{ ...celluleNote(nature), cursor: peutModifier && c ? 'pointer' : 'default' }}
                              title={peutModifier && c
                                ? (c.hsFichier ? 'Heures sup venues du fichier Excel — cliquer pour voir' : 'Cliquer pour les heures sup')
                                : undefined}
                              onClick={peutModifier && c ? () => setEditionHs({ jour: iso, iade: nom }) : undefined}>
                            {nature ? libelleNote(c.note) : ''}
                          </td>
                        </Fragment>
                      )
                    })}
                    {montreRempla && (
                    <td style={{ ...cellule, fontSize: 10, color: 'var(--color-text-secondary)' }}>
                      {(() => {
                        const duFichier = ligne.infos.remplacants ?? []
                        const connus = new Set(duFichier.map(n => n.trim().toLowerCase()))
                        const duDashboard = (remplaDashboard.get(iso) ?? [])
                          .filter(n => !connus.has(n.trim().toLowerCase()))
                        return (
                          <>
                            {duFichier.join(' · ')}
                            {duFichier.length > 0 && duDashboard.length > 0 && ' · '}
                            {duDashboard.map((nom, k) => (
                              <span key={nom} title="Saisi dans l'onglet « Rempla », pas encore dans le fichier"
                                    style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
                                {k > 0 && ' · '}{nom}
                              </span>
                            ))}
                          </>
                        )
                      })()}
                    </td>
                    )}
                    {/* Salles qui ne tournent pas — saisies dans l'onglet « Créneaux ».
                        Bloc B : un compte, « −2 salles le matin », parce qu'un
                        opérateur = une salle et que c'est le nombre qui sert. Les
                        noms restent dessous, en petit. Bloc A : la salle nommée,
                        journée entière en rouge, demi-journée en brun.
                        Colonne absente pour un compte IADE (cf. en-tête du fichier). */}
                    {montreCreneaux && (
                      <td style={{
                        ...cellule, fontSize: 10, color: 'var(--color-text-secondary)',
                        textAlign: 'left', padding: '2px 6px',
                      }}>
                        {(() => {
                          const duJour = creneauxParJour.get(iso) ?? []
                          const bilan = bilanBlocB(duJour)
                          const blocA = duJour.filter(c => c.secteur !== 'B')
                          return (
                            <>
                              {bilan.lignes.length > 0 && (
                                <div style={{ lineHeight: 1.3 }}>
                                  {segmentsBilanB(bilan).map(s => (
                                    <div key={s} style={{ color: COULEUR_CONGE, fontWeight: 700, fontSize: 11 }}>{s}</div>
                                  ))}
                                  <div style={{ color: 'var(--color-text-tertiary)', fontSize: 9 }}>
                                    Bloc B · {bilan.lignes.map(c => c.absent).join(', ')}
                                  </div>
                                </div>
                              )}
                              {blocA.map(c => (
                                <div key={`${c.moment}-${c.salle}`} style={{
                                  color: c.moment === 'journee' ? COULEUR_CONGE : '#9A5B12',
                                  fontWeight: 600, lineHeight: 1.3,
                                }}>
                                  {resumeCreneau(c)}
                                </div>
                              ))}
                            </>
                          )
                        })()}
                      </td>
                    )}
                    </tr>
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* ── Légende : les mêmes couleurs que le fichier Excel ──
           Absente en plein écran : la place va au planning. */}
      {joursTries.length > 0 && !pleinEcran && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, fontSize: 11, color: 'var(--color-text-secondary)' }}>
          {Object.entries(POSTES).map(([cle, p]) => (
            <span key={cle} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span style={{ width: 12, height: 12, borderRadius: 3, background: p.couleur }} />
              {p.libelle}
            </span>
          ))}
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span style={{
              background: COULEUR_CONGE, color: '#fff', fontSize: 10, fontWeight: 700,
              padding: '1px 6px', borderRadius: 3,
            }}>Congé</span>
            Colonne « Congé / HS » — les horaires restent affichés à côté, c'est le poste
            que couvre le remplaçant
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span style={{
              background: COULEUR_HS, color: '#7A4A0B', fontSize: 10, fontWeight: 700,
              padding: '1px 6px', borderRadius: 3,
            }}>+10 h</span>
            Heures supplémentaires, dans la même colonne
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span style={{ width: 12, height: 12, borderRadius: 3, background: COULEUR_VACANCES }} />
            Vacances scolaires
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span style={pastilleSem(null)}>Sem 4</span>
            Semaine de rotation, en tête de chaque semaine —
            <span style={pastilleSem('x')}>Sem 4 ⚠</span> rotation à vérifier (détail au survol)
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span style={{ width: 12, height: 12, borderRadius: 3, boxShadow: 'inset 0 0 0 2px var(--color-primary)' }} />
            Case modifiée dans le dashboard — le fichier Dropbox la reprend dans le quart d'heure
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span style={{ color: 'var(--color-primary)', fontWeight: 600 }}>Nom</span>
            Remplaçant saisi dans « Rempla » (pas encore dans le fichier)
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span style={{ color: COULEUR_CONGE, fontWeight: 700 }}>−2 salles le matin</span>
            Bloc B, un opérateur absent = une salle en moins
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span style={{ color: COULEUR_CONGE, fontWeight: 600 }}>Dr X</span>
            <span style={{ color: '#9A5B12', fontWeight: 600 }}>/ Dr X — matin</span>
            Bloc A, l'opérateur absent — le moment n'est dit que pour une demi-journée
          </span>
        </div>
      )}

      {edition && (
        <CaseEditeur
          jour={edition.jour}
          iade={edition.iade}
          caseAffichee={caseBaseEnEdition}
          brouillon={brouillon.get(cleCase(edition.jour, edition.iade)) ?? null}
          onAppliquer={appliquerBrouillon}
          onRevenirFichier={revenirFichier}
          onFermer={() => setEdition(null)}
        />
      )}

      {editionHs && (
        <HeuresSupCase
          jour={editionHs.jour}
          colonne={editionHs.iade}
          caseAffichee={indexBase.get(editionHs.jour)?.cases.get(editionHs.iade) ?? null}
          onFermer={() => setEditionHs(null)}
          onFait={heuresSupFaites}
        />
      )}
    </div>
  )
}
