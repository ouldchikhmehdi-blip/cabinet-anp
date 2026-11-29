import { useState, useEffect } from 'react'
import { setMasqueMontants } from './data/mockData'
import { useAuth } from './auth/AuthContext'
import { supabase } from './lib/supabase'
import { peutQuitter } from './utils/gardeNavigation'
import { peutGererCompta } from './utils/droitsCompta'
import Login from './auth/Login'
import EnrollMFA from './auth/EnrollMFA'
import AcceptInvitation from './auth/AcceptInvitation'
import ResetPassword from './auth/ResetPassword'
import Sidebar from './components/Sidebar'
import VueGlobale from './pages/VueGlobale'
import ChiffreAffaires from './pages/ChiffreAffaires'
import Facturation from './pages/Facturation'
import Depenses from './pages/Depenses'
import Consultations from './pages/Consultations'
import Retrocessions from './pages/Retrocessions'
import ChargesSalariales from './pages/ChargesSalariales'
import ReglesVirements from './pages/ReglesVirements'
import AdminUsers from './pages/AdminUsers'
import PlanningDesiderata from './pages/PlanningDesiderata'
import MonAgenda from './pages/MonAgenda'
import PlanningSuivi from './pages/PlanningSuivi'
import PlanningConstruction from './pages/PlanningConstruction'
import PlanningParService from './pages/PlanningParService'
import PlanningAffiche from './pages/PlanningAffiche'
import IadeMesConges from './pages/IadeMesConges'
import IadeMesHeuresSup from './pages/IadeMesHeuresSup'
import HeuresSupAValider from './pages/HeuresSupAValider'
import IadeCalendrier from './pages/IadeCalendrier'
import IadeGestion from './pages/IadeGestion'
import IadeApercu from './pages/IadeApercu'
import IadeAgendaPerso from './pages/IadeAgendaPerso'
import IadePlanning from './pages/IadePlanning'
import ProjetCabinet from './pages/ProjetCabinet'
import CrAg from './pages/CrAg'
import { peutLireProjet } from './utils/projetCabinet'
import { peutLireCrAg } from './utils/crAg'
import './index.css'

// Seules pages ouvertes à un compte IADE (cf. IADE.md). Tout le reste — financier,
// planning, comptes — lui est fermé côté écran ET côté base (RLS).
// « iade-planning » est le seul écran commun aux agents et aux associés : même
// page, mêmes données, en lecture seule des deux côtés.
const PAGES_IADE = ['iade-planning', 'iade-mes-conges', 'iade-mes-heures-sup', 'iade-calendrier', 'iade-agenda-perso']

// Seules pages ouvertes à l'agent IA (compte IADE porteur de is_agent_ia, cf.
// IADE.md § 1 et supabase/agent_ia.sql) : la gestion des congés, heures sup et
// remplaçants, créneaux fermés et synthèse comptable — tous les onglets — et le planning IADE,
// qu'il peut modifier. Tout le reste lui est fermé, écran ET base.
// « projet-cabinet » (feuille de route du cabinet de consultation) ouverte le 2026-11-29 :
// l'agent y écrit à la place de Mehdi (supabase/projet_cabinet.sql).
const PAGES_AGENT_IA = ['iade-gestion', 'iade-planning', 'projet-cabinet']
// Synthèse comptable ouverte le 2026-11-24 (demande de Mehdi) : elle ne montre que des
// congés et heures sup que l'agent lit déjà — aucun droit en base à ajouter.
const ONGLETS_AGENT_IA = ['conges', 'compteurs', 'hs', 'creneaux', 'rempla', 'synthese']

// Écran d'attente plein cadre — le même partout, pour qu'une transition ne
// ressemble jamais à une page cassée.
function EcranNeutre({ children }) {
  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: 'var(--color-bg)',
      color: 'var(--color-text-secondary)',
      fontSize: 14,
    }}>
      {children}
    </div>
  )
}

export default function App() {
  const { session, profile, aal, nextAal, loading, recovery, siegesPrets, profilCharge } = useAuth()
  // Onglet initial : lu depuis l'URL (?page=...) pour permettre l'ouverture
  // d'un onglet précis dans une nouvelle fenêtre (clic du milieu dans la sidebar).
  const [page, setPage] = useState(() => {
    const p = new URLSearchParams(window.location.search).get('page')
    return p || 'vue-globale'
  })
  const [masque, setMasque] = useState(() => localStorage.getItem('masque') === '1')
  const [sombre, setSombre] = useState(() => localStorage.getItem('theme') === 'sombre')

  // Détecte un token d'invitation dans l'URL
  const inviteToken = new URLSearchParams(window.location.search).get('invite')

  // Synchronise le drapeau monétaire avant le rendu des pages (idempotent, pas de flicker)
  setMasqueMontants(masque)

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', sombre ? 'sombre' : 'clair')
    localStorage.setItem('theme', sombre ? 'sombre' : 'clair')
  }, [sombre])

  const toggleMasque = () => {
    setMasque(prev => {
      const next = !prev
      localStorage.setItem('masque', next ? '1' : '0')
      return next
    })
  }

  const toggleSombre = () => setSombre(prev => !prev)

  // ── Gating d'authentification ─────────────────────────────────────────────
  //
  // Priorité des états :
  //   1. Chargement initial → écran neutre
  //   2. Lien d'invitation → AcceptInvitation (avant vérif session)
  //   3. Pas de session → Login
  //   4. Retour d'un lien « mot de passe oublié » → ResetPassword (avant tout routage AAL/2FA)
  //   5. Session AAL1 d'un compte IADE → accès direct à ses congés (2FA non exigée)
  //   6. Session AAL1 sans facteur TOTP (nextAal='aal1') → EnrollMFA obligatoire
  //   7. Session AAL1 avec facteur enrôlé (nextAal='aal2') → Login (étape code)
  //   8. Session AAL2 → dashboard (ci-dessous)

  if (loading) {
    return <EcranNeutre>Chargement…</EcranNeutre>
  }

  // Invitation dans l'URL — elle passe AVANT tout le reste, session ouverte ou non.
  //
  // La condition portait « && !session », qui contredisait ce commentaire et la
  // table des priorités ci-dessus : sur un appareil où une session traînait, le
  // lien d'invitation était IGNORÉ EN SILENCE et l'invité tombait sur l'écran de
  // la session en place — l'enrôlement 2FA, s'il s'agissait d'un associé sans
  // TOTP. Une IADE s'est ainsi vu réclamer une 2FA dont elle est dispensée, sans
  // que son compte existe (2026-09-11).
  //
  // La personne invitée n'est jamais celle qui est connectée : on ferme donc la
  // session en place avant d'ouvrir l'écran d'invitation. Sinon la création du
  // compte et le `signInWithPassword` qui suit se heurteraient à la session
  // précédente, et on ne saurait plus qui est connecté.
  if (inviteToken) {
    if (session) {
      supabase.auth.signOut()
      return <EcranNeutre>Préparation de votre inscription…</EcranNeutre>
    }
    return <AcceptInvitation token={inviteToken} />
  }

  if (!session) {
    return <Login />
  }

  // Retour d'un lien « mot de passe oublié » : afficher l'écran nouveau mot de passe
  // AVANT le routage AAL (sinon la session AAL1 + TOTP enrôlé enverrait sur l'écran code 2FA).
  if (recovery) {
    return <ResetPassword />
  }

  // Session présente mais pas encore AAL2
  if (aal !== 'aal2') {
    // On ne peut trancher qu'en connaissant le profil : un compte IADE est
    // dispensé de 2FA (il n'accède qu'à ses congés, et la base exige l'AAL2
    // pour tout le reste — cf. supabase/securite_aal2.sql).
    if (!profilCharge) {
      return <EcranNeutre>Chargement…</EcranNeutre>
    }

    if (!profile?.is_iade) {
      // Aucun facteur TOTP enrôlé → forcer l'enrôlement
      if (nextAal === 'aal1' || nextAal === null) {
        return <EnrollMFA />
      }
      // Facteur enrôlé mais pas encore challengé cette session → retour au Login (étape code)
      return <Login />
    }
  }

  // Compte désactivé (vérif supplémentaire côté client)
  if (profile?.status === 'disabled') {
    return (
      <div style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'var(--color-bg)',
        gap: 16,
      }}>
        {/* Deux cas mènent ici : accès révoqué par un admin, ou connexion (Google)
            avec une adresse jamais invitée — le compte naît alors désactivé. */}
        <div style={{ fontSize: 15, color: 'var(--color-text)', textAlign: 'center', maxWidth: 380, lineHeight: 1.5 }}>
          Ce compte n'a pas accès au dashboard SARM.<br />
          <span style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>
            L'accès est réservé aux personnes invitées. Si vous pensez qu'il s'agit d'une
            erreur, contactez l'administrateur.
          </span>
        </div>
        <button
          onClick={() => supabase.auth.signOut()}
          style={{
            padding: '8px 20px',
            background: 'var(--color-primary)',
            color: '#fff',
            border: 'none',
            borderRadius: 'var(--radius-md)',
            cursor: 'pointer',
          }}
        >
          Se déconnecter
        </button>
      </div>
    )
  }

  // Liste des associés (initiales) pas encore appliquée à ASSOCIES : attendre avant
  // d'afficher tout écran qui s'en sert (planning, comptes) — cf. AuthContext.siegesPrets.
  if (!siegesPrets) {
    return (
      <div style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'var(--color-bg)',
        color: 'var(--color-text-secondary)',
        fontSize: 14,
      }}>
        Chargement…
      </div>
    )
  }

  // ── Compte IADE : accès limité à ses congés et au calendrier de l'équipe ──
  // Toute autre page (y compris via ?page=…) retombe sur « Mes congés ».
  const estIade = profile?.is_iade === true
  const estAgentIa = estIade && profile?.is_agent_ia === true
  const peutGererIade = profile?.is_gestion_iade === true || profile?.is_faiseur === true || profile?.role === 'admin'

  // ── Agent IA : deux écrans, rien d'autre ──
  // Toute autre page (y compris via ?page=…) retombe sur « Congés, HS et rempla ».
  if (estAgentIa) {
    const pageAgent = PAGES_AGENT_IA.includes(page) ? page : 'iade-gestion'
    return (
      <div className="iade-shell" style={{ display: 'flex', height: '100vh', overflow: 'hidden' }}>
        <Sidebar
          currentPage={pageAgent}
          onNavigate={(p) => { if (peutQuitter()) setPage(p) }}
          masque={masque}
          onToggleMasque={toggleMasque}
          sombre={sombre}
          onToggleSombre={toggleSombre}
          isIade
          isAgentIa
        />
        <main style={{ flex: 1, overflow: 'auto', padding: '24px', background: 'var(--color-bg)' }}>
          {pageAgent === 'iade-planning' ? <IadePlanning />
            : pageAgent === 'projet-cabinet' ? <ProjetCabinet />
              : <IadeGestion onglets={ONGLETS_AGENT_IA} />}
        </main>
      </div>
    )
  }

  if (estIade) {
    // Un agent qui se connecte vient d'abord voir SES journées, pas poser un congé :
    // il arrive donc sur « Planning IADE », qui est aussi le premier onglet du menu.
    // Un lien direct (`?page=…`) garde la main : il mène où il dit.
    const pageIade = PAGES_IADE.includes(page) ? page : 'iade-planning'
    // .iade-shell : bascule en bandeau horizontal sous 700 px (cf. src/index.css).
    // Ces comptes consultent l'app depuis leur téléphone.
    return (
      <div className="iade-shell" style={{ display: 'flex', height: '100vh', overflow: 'hidden' }}>
        <Sidebar
          currentPage={pageIade}
          onNavigate={(p) => { if (peutQuitter()) setPage(p) }}
          masque={masque}
          onToggleMasque={toggleMasque}
          sombre={sombre}
          onToggleSombre={toggleSombre}
          isIade
        />
        <main style={{ flex: 1, overflow: 'auto', padding: '24px', background: 'var(--color-bg)' }}>
          {pageIade === 'iade-calendrier' ? <IadeCalendrier />
            : pageIade === 'iade-agenda-perso' ? <IadeAgendaPerso />
              : pageIade === 'iade-mes-heures-sup' ? <IadeMesHeuresSup />
                : pageIade === 'iade-planning' ? <IadePlanning />
                  : <IadeMesConges />}
        </main>
      </div>
    )
  }

  // ── Vue PLEIN ÉCRAN (sans sidebar) — calendrier des desiderata, ouvert en nouvel onglet ──
  // Page contextuelle ouverte depuis « Ouverture du planning » (pas une entrée de navigation).
  if (page === 'planning-affiche') {
    return profile?.is_faiseur ? <PlanningAffiche /> : <VueGlobale />
  }

  // ── Dashboard (AAL2 confirmé) ─────────────────────────────────────────────
  const renderPage = () => {
    switch(page) {
      case 'vue-globale':      return <VueGlobale />
      case 'chiffre-affaires': return <ChiffreAffaires />
      case 'facturation':      return <Facturation />
      case 'charges-salariales': return <ChargesSalariales />
      // Anciennes entrées du menu, devenues sous-onglets de « Charges salariales »
      case 'salaries-cdi':
      case 'remplacants-iade':
      case 'remplacants-mar':  return <ChargesSalariales key={page} initial={page} />
      case 'depenses':         return <Depenses />
      case 'consultations':    return <Consultations />
      case 'retrocessions':    return <Retrocessions />
      case 'regles-virements': return <ReglesVirements lectureSeule={!peutGererCompta(profile)} />
      case 'planning-desiderata': return <PlanningDesiderata />
      case 'mon-agenda':          return profile?.initiales ? <MonAgenda /> : <VueGlobale />
      case 'planning-calendrier': return profile?.is_faiseur ? <PlanningConstruction /> : <VueGlobale />
      case 'planning-suivi':      return profile?.is_faiseur ? <PlanningSuivi /> : <VueGlobale />
      case 'planning-par-service': return profile?.is_faiseur ? <PlanningParService /> : <VueGlobale />
      case 'iade-gestion':        return peutGererIade ? <IadeGestion /> : <VueGlobale />
      case 'iade-calendrier':     return peutGererIade ? <IadeCalendrier /> : <VueGlobale />
      case 'iade-apercu':         return peutGererIade ? <IadeApercu /> : <VueGlobale />
      // « Récap planning » n'est plus une page : c'est un bloc de l'onglet
      // « Synthèse comptable ». On y renvoie ceux qui gardent l'ancien écran ouvert.
      case 'iade-recap-planning': return peutGererIade ? <IadeGestion /> : <VueGlobale />
      case 'iade-agenda-perso':   return peutGererIade ? <IadeAgendaPerso /> : <VueGlobale />
      // Ouvert à TOUT associé : chacun peut être désigné par un IADE comme
      // celui qui lui a demandé des heures sup (la RPC ne lui montre que les siennes).
      case 'heures-sup-a-valider': return <HeuresSupAValider />
      // Même écran que celui des agents IADE : savoir qui est au bloc concerne
      // autant les MAR que les IADE, et un seul écran évite deux vérités.
      case 'iade-planning':        return <IadePlanning />
      // Feuille de route du cabinet de consultation : les associés lisent, l'admin écrit.
      case 'projet-cabinet':   return peutLireProjet(profile) ? <ProjetCabinet /> : <VueGlobale />
      // Synthèse des CR d'AG : les associés seulement (ni IADE, ni agent IA) — RLS cr_ag.sql.
      case 'cr-ag':            return peutLireCrAg(profile) ? <CrAg /> : <VueGlobale />
      case 'admin-users':      return profile?.role === 'admin' ? <AdminUsers /> : <VueGlobale />
      default:                 return <VueGlobale />
    }
  }

  return (
    <div style={{ display: 'flex', height: '100vh', overflow: 'hidden' }}>
      <Sidebar
        currentPage={page}
        onNavigate={(p) => { if (peutQuitter()) setPage(p) }}
        masque={masque}
        onToggleMasque={toggleMasque}
        sombre={sombre}
        onToggleSombre={toggleSombre}
        isAdmin={profile?.role === 'admin'}
        isFaiseur={profile?.is_faiseur === true}
        hasInitiales={!!profile?.initiales}
        peutLireProjet={peutLireProjet(profile)}
        peutLireCrAg={peutLireCrAg(profile)}
        peutGererIade={peutGererIade}
      />
      <main style={{
        flex: 1,
        overflow: 'auto',
        padding: '24px',
        background: 'var(--color-bg)'
      }}>
        {renderPage()}
      </main>
    </div>
  )
}
