# CLAUDE.md — Dashboard financier SARM

> Fichier de contexte pour Claude Code. Le but : donner à l'assistant tout le contexte du projet pour qu'il produise du code prêt à coller et des docs claires, sans tout réexpliquer à chaque session.
>
> **Docs de référence à lire avant de toucher l'auth ou la DB : `AUTH.md` (setup + tests complets) et `supabase/schema.sql` (schéma + RLS). Elles font foi.**
>
> **Le site a deux parties indépendantes : le _dashboard financier_ (décrit ci-dessous) et le _planning_ (aide à la fabrication du planning d'anesthésie). Avant toute intervention sur le planning, lire `PLANNING.md` à la racine — il fait foi pour ce module.**
>
> **Onglet _Consultations_ → tout est dans `CONSULTATIONS.md` (racine), qui fait foi : le lire avant toute intervention sur les consultations. Ses données sont _réelles_ (Doctolib 2022→2026).**
>
> **Module _Congés IADE_ (comptes restreints des infirmiers anesthésistes) → `IADE.md` (racine), qui fait foi : le lire avant toute intervention sur les comptes IADE ou leurs congés.**

---

## 0. Carte des docs — routage (lire en premier)

> Table d'aiguillage : selon ce sur quoi porte la question, le **doc qui fait foi** et les **fichiers clés**. Ouvrir le doc concerné avant toute intervention. Tous les docs sont **à la racine** (convention verrouillée : ne pas les déplacer, les renvois en dépendent).

| La question porte sur… | Doc qui fait foi | Fichiers de code clés |
|---|---|---|
| Vue d'ensemble, stack figée, sécurité globale, conventions, état d'avancement | **`CLAUDE.md`** (ce fichier) | `src/App.jsx`, `src/lib/`, `src/components/Sidebar.jsx` |
| Dashboard financier (CA, dépenses, rétrocessions, règles de virements, remplaçants, salariés CDI) | **`CLAUDE.md`** §1 + §4 (règle données) | `src/pages/{VueGlobale,ChiffreAffaires,Depenses,Retrocessions,ReglesVirements,ChargesSalariales,RemplacantsMAR,RemplacantsIADE,SalariesCDI}.jsx`, `src/data/` (mock) |
| Authentification, 2FA (TOTP/AAL2), invitations, connexion Google, gestion des comptes | **`AUTH.md`** | `src/auth/`, `src/pages/AdminUsers.jsx`, `api/{invite,accept,promote,revoke}.js` |
| Planning d'anesthésie (trames, desiderata, gardes, week-ends, vacances, réa, agenda…) | **`PLANNING.md`** | `src/pages/Planning*.jsx` + `MonAgenda.jsx`, `src/pages/planning/`, `supabase/planning_*.sql` |
| Consultations (données **réelles** Doctolib) | **`CONSULTATIONS.md`** | `src/pages/Consultations.jsx`, `src/components/ImportConsultations.jsx`, `supabase/planning_consultations*.sql` |
| Congés IADE, **heures supplémentaires** et **affichage du planning IADE** (comptes restreints, dépôt / validation, lecture) | **`IADE.md`** | `src/pages/Iade*.jsx`, `src/pages/HeuresSupAValider.jsx`, `src/components/iade/`, `src/utils/iadeConges{,Api}.js`, `src/utils/iadeHeuresSup{,Api}.js`, `src/utils/iadePlanning{,Api}.js`, `src/utils/{planningColle,iadeAgendaApi}.js`, `api/agenda-iade.js`, `api/iade-notify.js`, `supabase/iade_conges.sql`, `supabase/iade_compteur_conges.sql`, `supabase/iade_heures_sup.sql`, `supabase/iade_agenda.sql`, `supabase/iade_planning.sql` |
| **Comptabilité** : import OFX, classement, règles, pages finance sur les vraies lignes | **`compta/README.md`** (+ `CLAUDE.md` §4) | `compta/moteur.js` (moteur partagé), `compta/regles.json`, `compta/classer.js`, `compta/importer.js`, `src/data/{compta,comptaApi,categories,periode}.js`, `src/pages/ReglesVirements.jsx`, `supabase/compta.sql` ; sorties hors dépôt dans `~/partage/compta/classe/` |
| **Facturation** : facturé / réglé par mois et facturé par chirurgien (justificatifs FAC/RED de la clinique, recoupement par n° de séjour) | **`compta/README.md`** § Facturation | `compta/facturationMoteur.js`, `compta/facturation.js` (mini PC), `src/data/{facturation,facturationApi,facturationChirurgiens,facturationImport}.js`, `src/components/ImportFacturation.jsx` (import depuis le site), `src/pages/Facturation*.jsx`, `supabase/facturation{,_import}.sql` ; sorties hors dépôt dans `~/partage/facturation/` |
| **Feuille de route du cabinet de consultation** (achat des locaux, banque, logiciels, honoraires, secrétariat) : lignes classées par catégorie, lues par les associés, écrites par l'admin et l'agent IA | **`supabase/projet_cabinet.sql`** (en-tête) | `src/pages/ProjetCabinet.jsx`, `src/utils/projetCabinet{,Api}.js` (catégories dans `projetCabinet.js`) |
| Schéma DB, RLS, triggers, sécurité en base | **`supabase/schema.sql`** (+ `securite_aal2.sql`, `connexion_google.sql`) | `supabase/*.sql` |

Les blockquotes ci-dessus détaillent les mises en garde (données réelles, « fait foi ») ; ce tableau est le point d'entrée rapide.

---

## 1. Présentation du projet

Tableau de bord financier privé pour **SARM** (Service Anesthésie Réanimation Millénaire), cabinet d'anesthésie-réanimation organisé en **8 associés à parts égales**.

- **Dossier / repo** : `cabinet-anp`
- **Hébergement** : Vercel — **une seule adresse de référence : `sarm-dashboard.vercel.app`** (cf. § 2 « Hébergement » pour les doublons à supprimer)
- **Dev** : VS Code, en local (`http://localhost:5173`)
- **Public** : strictement les 8 associés. **Accès sur invitation seulement, aucune inscription publique.**

### Pages du dashboard (`src/pages/`)
- `VueGlobale.jsx` — Vue globale
- `ChiffreAffaires.jsx` — Chiffre d'affaires
- `Consultations.jsx` — Consultations
- `Depenses.jsx` — Dépenses
- `ReglesVirements.jsx` — Règles virements
- `Retrocessions.jsx` — Rétrocessions
- `ChargesSalariales.jsx` — Charges salariales : sous-onglets `SuiviMensuelCharges.jsx` (Suivi mensuel : salaires + rempla + cotisations, détail du mois), `SalariesCDI.jsx` (Salariés CDI), `RemplacantsMAR.jsx` (Rempla MAR), `RemplacantsIADE.jsx` (Rempla IADE), `ComparaisonCharges.jsx` (Comparaison des postes, cochables) ; postes dans `src/data/postesSalariaux.js`
- `AdminUsers.jsx` — Gestion des accès (entrée **« Comptes »** dans la sidebar, **admins uniquement**)

Fonctionnalités transverses : **filtres par période** et **comparaison année vs année**.

---

## 2. Stack technique (figée)

### Frontend
- **React 19 + Vite** — SPA, **JSX sans TypeScript**
- **Recharts** — graphiques · **Lucide React** — icônes
- **CSS inline + variables CSS** — pas de framework CSS (ni Tailwind, ni autre)

### Auth & DB
- **Supabase Auth** — email/password + **TOTP 2FA obligatoire** (AAL2), **exigée par la RLS elle-même** (`public.est_aal2()`, cf. `supabase/securite_aal2.sql`) et non plus seulement par le front. Seule exception : les **comptes IADE**, qui se connectent sans 2FA et n'atteignent que leurs congés (cf. `IADE.md`)
- **Supabase PostgreSQL** — tables `profiles` + `invitations`, **RLS** (schéma : `supabase/schema.sql`)

### Backend / API
- **Vercel Functions** (`/api`) pour les opérations sensibles, avec clé `service_role` côté serveur :
  `/api/invite` · `/api/accept` · `/api/promote` · `/api/revoke`
- ⚠️ **Plafond de 12 fonctions serverless par déploiement** (plan Vercel *hobby* de l'équipe
  « SARM's projects »). Le dossier `api/` en contient **12** : la limite est atteinte.
  **Ajouter un 13ᵉ fichier fait échouer le déploiement**, et `npm run build` en local n'y voit
  rien — il ne compile que le front. Une nouvelle route se **greffe sur un endpoint existant**
  (c'est pourquoi `/api/iade-notify` porte les notifications congés *et* heures sup), sauf à
  passer le compte en plan payant. Les fichiers de `api/_lib/` ne comptent pas : Vercel ignore
  ce qui commence par `_`.
- **Gmail (SMTP via Nodemailer)** — envoi des e-mails d'invitation, sans domaine à vérifier (cf. `AUTH.md` § Étape 5)

### Hébergement
- **Vercel** — front + fonctions serverless (`vercel.json`). Équipe **« SARM's projects »** `team_I6GzlV55DLnD2JuWePgCpOlf`, plan *hobby*.

**Adresse de référence, la seule à communiquer :** `https://sarm-dashboard.vercel.app`
(projet Vercel **`sarm-dashboard`** `prj_qiWMciweUPN567QPSXM5wU1ig69v` — le projet actif).
C'est aussi la seule adresse déclarée dans Supabase → *Authentication → URL Configuration*
(cf. `AUTH.md` § 1) et dans `VITE_APP_URL` : **tout lien d'invitation, de réinitialisation
ou de décision d'heures sup part vers elle**, quelle que soit l'adresse par laquelle on est entré.

⚠️ **Deux doublons subsistent, à supprimer côté Vercel** (relevé le 24/08/2026) :

| Adresse | Ce que c'est | État constaté |
|---|---|---|
| `cabinet-anp-b32k.vercel.app` | *alias* du projet actif | sert la bonne application — simple porte d'entrée en double |
| `cabinet-anp.vercel.app` | **ancien projet** `prj_sya4JWd19z4wIC5zpH1gDSuOtWbV`, branché sur le même dépôt GitHub | build cassé (aucune variable `VITE_*` : le front ne joint pas Supabase) et `/api/*` en erreur 500 |

L'ancien projet **reconstruit le dépôt à chaque `git push`** : deux déploiements par commit,
deux vérifications GitHub, et **deux e-mails d'échec** quand un build casse. Le supprimer
(Vercel → projet `cabinet-anp` → *Settings* → *Delete Project*) supprime ce bruit ;
retirer l'alias `cabinet-anp-b32k` (projet actif → *Settings* → *Domains*) laisse une adresse unique.

- **Accès MCP Vercel** (Claude Code) : serveur déclaré dans `.mcp.json` (`https://mcp.vercel.com`, OAuth,
  sans secret committé). ⚠️ **En pratique cet accès ne fonctionne pas** : la session OAuth voit l'équipe
  mais renvoie `403 Forbidden` sur les déploiements et une liste vide sur les projets (vérifié le 24/08/2026).
  Pour consulter l'état réel d'un déploiement sans le tableau de bord, passer par les statuts GitHub :
  `gh api repos/:owner/:repo/commits/<sha>/status --jq '.statuses[] | "\(.context) : \(.state)"'`.

---

## 3. Arborescence du projet

```
cabinet-anp/
├── .claude/                      # config Claude Code
├── api/                          # Vercel Functions : invite / accept / promote / revoke
├── dist/                         # build (généré)
├── public/
├── src/
│   ├── assets/
│   ├── auth/                     # logique d'auth (Supabase, MFA, gardes de route)
│   ├── components/
│   │   ├── BoutonExport.jsx
│   │   ├── GestionPraticiens.jsx
│   │   ├── ImportConsultations.jsx
│   │   ├── KpiCard.jsx
│   │   ├── PeriodeFilter.jsx
│   │   ├── SelecteurCategorie.jsx
│   │   └── Sidebar.jsx
│   ├── data/                     # ⚠️ DONNÉES FICTIVES uniquement
│   │   ├── categories.js
│   │   ├── consultations.js
│   │   ├── consultationsReglesDefaut.js
│   │   └── mockData.js
│   ├── lib/                      # client Supabase, utilitaires
│   ├── pages/                    # voir §1
│   ├── utils/
│   ├── App.jsx · App.css · index.css · main.jsx
├── supabase/
│   └── schema.sql                # schéma DB + triggers + RLS
├── .env                          # secrets locaux (NON committé) — modèle : .env.example
├── AUTH.md                       # guide setup + tests de l'authentification
├── CLAUDE.md                     # ce fichier
├── vercel.json · vite.config.js · eslint.config.js · index.html · README.md
└── package.json
```

---

## 4. Règle critique sur les données — À NE JAMAIS ENFREINDRE

- Données financières du dashboard : **en base depuis le 2026-10-30** (`compta_transactions`, derrière RLS + 2FA). `src/data/mockData.js` ne garde que des helpers d'affichage, plus aucune série.
- Les **vraies données = relevés bancaires** (OFX/CSV), déposés dans `~/partage/compta/` (hors dépôt).
- **Lecture locale autorisée depuis le 2026-10-30** (décision drmoc) : Claude Code peut lire ces relevés sur le mini PC pour bâtir et appliquer les règles de classement (`compta/`, cf. `compta/README.md`).
- **Interdits maintenus** : aucun montant réel, aucun libellé réel, aucune ligne bancaire dans un **commit**, un **mock**, une **doc**, un **test** ou un message public. Les sorties du classement vont dans `~/partage/compta/classe/`, jamais dans le dépôt (`.gitignore`).
- Données réelles dans l'app : uniquement via le backend sécurisé (Supabase Storage + PostgreSQL derrière RLS), jamais dans le bundle.
- Besoin d'un exemple de structure → **données factices anonymisées** seulement (cf. `compta/classer.test.js`).
- Le bundle ne contient plus de donnée financière (ni mock, ni règles : le dictionnaire de règles, qui porte des noms de salariés, vit en base). La **Vercel Deployment Protection** (mot de passe) n'est donc plus indispensable, mais drmoc a choisi de la **garder** (2026-10-31) en plus de la connexion 2FA.

---

## 5. Modèle de données & sécurité Supabase

Schéma de référence : **`supabase/schema.sql`**.

**Enums**
- `user_role` : `admin` | `user` (`user` = lecture seule)
- `user_status` : `active` | `disabled`

**Drapeaux de rôle sur `profiles`** (au-delà de l'enum) : `is_faiseur` (faiseur de planning, cf. `PLANNING.md`), `is_iade` (compte restreint aux congés), `is_gestion_iade` (valide les congés IADE) — cf. `IADE.md` — et `is_compta` (ajoute les consultations Doctolib et tient « Règles virements » : import du relevé, règles, classement des lignes — cf. `supabase/role_compta.sql`).

**Table `profiles`** (1 ligne par `auth.users`)
- `id` (uuid, FK `auth.users`, `on delete cascade`), `email`, `role` (défaut `user`), `status` (défaut `active`), `created_at`, `updated_at`
- Index sur `role` et `status` · trigger `touch_updated_at` qui met à jour `updated_at`
- **Création gérée par trigger** `handle_new_user` (voir plus bas) — **pas d'INSERT/DELETE client**

**Table `invitations`**
- `token_hash` : **seul le hash est stocké**, jamais le token brut · `expires_at` (now()+48h, posé par le serverless) · `used_at` (non null ⇒ consommée → **usage unique**) · `invited_by`
- Index unique partiel : **au plus une invitation active par e-mail** (`where used_at is null`)
- **Aucune écriture client** : toutes les écritures passent par le `service_role` dans les fonctions `/api`

**RLS (activée sur les deux tables)**
- `is_admin()` : fonction **`SECURITY DEFINER`** (bypass RLS pour éviter la récursion), réservée à `authenticated` ; utilisée dans les policies au lieu d'une sous-requête directe. **Exige l'AAL2** (comme `is_faiseur()`) depuis `supabase/securite_aal2.sql` : un jeton obtenu avec le seul mot de passe n'ouvre plus rien du cabinet
- `profiles` SELECT : sa propre ligne **ou** admin · `profiles` UPDATE : **admins uniquement** (défense en profondeur ; les vraies opérations passent par le `service_role` qui ignore la RLS)
- `invitations` SELECT : **admins uniquement** (écran d'audit)

**Sécurité du rôle (anti-élévation de privilèges)**
- Depuis `supabase/connexion_google.sql`, le rôle et les drapeaux sont lus **dans la table `invitations`** (écrite uniquement par le `service_role`), plus dans `raw_user_meta_data`. Le trigger `handle_new_user` applique la règle : **adresse invitée → compte actif avec les droits de son invitation ; adresse non invitée → compte `disabled`**. C'est ce qui permet d'activer « Continuer avec Google » sans ouvrir le site à tout compte Gmail — et un compte créé à la main dans le dashboard Supabase naît donc désactivé.

**Premier admin** : créé **manuellement** (Auth → Users, « Auto Confirm User »), puis en SQL :
`update public.profiles set role='admin' where email='...';` — TOTP enrôlé à la 1ʳᵉ connexion.

---

## 6. Flux d'authentification (résumé)

```
Front (React + Vite)
├─ supabase.auth.signInWithPassword()   → Supabase Auth (JWT)
├─ supabase.auth.mfa.verify()           → TOTP obligatoire (AAL2)
├─ supabase.from('profiles').select()   → DB + RLS (JWT requis)
├─ POST /api/invite   → Vercel Function ┐
├─ POST /api/accept   → Vercel Function │  service_role,
├─ POST /api/promote  → Vercel Function │  jamais dans le front
└─ POST /api/revoke   → Vercel Function ┘
```

- Connexion → si pas de TOTP enrôlé, **écran d'enrôlement QR code** → app authenticator → code 6 chiffres → dashboard.
- `revoke` coupe les sessions **instantanément** (redirection login).
- Détails complets (setup Supabase, Resend, env, scénarios de test, curl) : **`AUTH.md`**.

---

## 7. Variables d'environnement

Modèle dans `.env.example`. Ne **jamais** committer `.env`.

| Variable | Côté | Note |
|---|---|---|
| `VITE_SUPABASE_URL` | front (build) | Project URL Supabase |
| `VITE_SUPABASE_ANON_KEY` | front (build) | anon public |
| `VITE_APP_URL` | front (build) | URL du site (prod) |
| `SUPABASE_URL` | serveur | sans préfixe `VITE_` |
| `SUPABASE_SERVICE_ROLE_KEY` | serveur | **secret — jamais exposé** |
| `GMAIL_USER` | serveur | adresse Gmail émettrice |
| `GMAIL_APP_PASSWORD` | serveur | **secret** — mot de passe d'application Google (16 car.) |

Après ajout/modif des variables sur Vercel → **Redeploy** (le build relit les variables).

---

## 8. Conventions de livraison

- Code **prêt à coller**, avec **chemin exact** (`src/pages/...`, `src/auth/...`, `api/...`).
- Respecter la stack : **React 19 + Vite, JSX sans TypeScript, CSS inline + variables CSS** (pas de Tailwind / Next / TS sans validation).
- **Réutiliser les composants existants** (`KpiCard`, `PeriodeFilter`, `Sidebar`…) plutôt que d'en recréer.
- Jamais de secret dans le code front ou un commit ; `service_role` et `RESEND_API_KEY` restent côté serveur (`/api`).
- Changements **incrémentaux et testables** ; fournir une **doc claire** (étapes, env, commandes).
- **Qualité du code — lint toujours propre.** `npm run lint` doit rester **à zéro problème** (zéro erreur, zéro avertissement). Toute intervention laisse le lint vert : corriger ses propres signalements avant de livrer, et ne jamais introduire de nouvelle erreur/avertissement. Si un cas est intentionnel et légitime, le neutraliser par un `// eslint-disable-next-line <règle>` **ciblé et commenté** (jamais de désactivation globale). `npm run build` doit aussi passer.

---

## 9. État d'avancement

> Scaffolding présent ; vérifier `AUTH.md` + `schema.sql` pour l'état réel et ce qui reste à brancher.

- [x] Dashboard complet (toutes pages, filtres, comparaison annuelle) — données fictives `src/data/`
- [x] Stack figée + scaffolding auth (`src/auth/`, `src/lib/`, `api/`, `schema.sql`, `AdminUsers.jsx`, `AUTH.md`)
- [x] Architecture sécurité définie : invitation-only, TOTP AAL2, service_role côté serveur, RLS
- [x] Schéma SQL prêt (`supabase/schema.sql`) : enums, triggers, `is_admin()`, policies
- [ ] Schéma **exécuté** dans un projet Supabase (tables `profiles`/`invitations` visibles + RLS active)
- [ ] Auth de bout en bout testée (login → TOTP → dashboard)
- [ ] Vercel Functions opérationnelles (`invite`/`accept`/`promote`/`revoke`)
- [x] **Envoi e-mail basculé Resend → Gmail** (SMTP/Nodemailer, code livré 2026-08-19)
- [ ] Poser `GMAIL_USER` + `GMAIL_APP_PASSWORD` sur Vercel puis **Redeploy** (cf. `AUTH.md` § Étape 5)
- [ ] **Déploiement Vercel** + variables d'env + protection mot de passe intérimaire
- [x] **Migration `src/data/*` (mock) → tables Supabase** + RLS AAL2 : fait pour la compta le 2026-10-30 (`supabase/compta.sql`) ; les consultations ont leur propre chemin (`CONSULTATIONS.md`)
- [x] **Compta : règles de classement + script local** (`compta/regles.json`, `compta/classer.js`, tests à données fictives) — 2026-10-30. Relevé 2025 classé dans `~/partage/compta/classe/` ; reste à la comptable : Société Générale, petits prélèvements Clinique du Millénaire, SAS Millénaire Clinique, Clémentville, Infogem, SIE, chèques ; second virement permanent mensuel (`ZZ1…`) à confirmer.
- [x] **Compta, lot 2 (2026-10-30)** : page « Règles virements » réelle (import OFX, file d'attente, dictionnaire, reclassement), `categories.js` = taxonomie validée, pages finance sur `compta_transactions` (`src/data/compta.js`), `compta/importer.js`.
- [ ] ⚠️ **Exécuter `supabase/compta.sql`** dans le SQL Editor, puis amorcer : `node compta/importer.js ~/partage/compta/E3144507.ofx --annee 2025 --regles-locales` (variables `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY`). Le connecteur Supabase de Claude Code n'a pas eu le droit d'écrire.
- [x] Pages finance vérifiées en prod sur les vraies données (2026-10-31) ; Vercel Deployment Protection **gardée** par choix.
- [ ] Compta, à venir : explorateur de lignes (recherche / filtre par catégorie et mois), export comptable annuel, colonne « associé » sur les cartes.
- [ ] ⚠️ **Supprimer l'ancien projet Vercel `cabinet-anp`** (`prj_sya4JWd19z4wIC5zpH1gDSuOtWbV`) et
      l'alias `cabinet-anp-b32k.vercel.app`, pour ne garder qu'une adresse (cf. § 2 « Hébergement »).
      Tant qu'il existe, chaque `git push` déclenche deux déploiements et double les e-mails d'échec.

### Module congés IADE (cf. `IADE.md`)
- [x] Écrans agent / gestion / aperçu, endpoints, RLS, tests — livré le 2026-08-17
- [x] Migrations appliquées en base (`iade_conges`, `securite_aal2`, `invitation_nom_complet`, `connexion_google`, `iade_conges_jour_par_jour`)
- [x] Saisie **jour par jour** (congé payé / récupération de jour férié), **sans motif demandé à l'agent** — 2026-08-24
- [x] **Synthèse mensuelle** copiable pour la comptable (congés **et** heures sup validés) — 2026-08-24
- [x] **Heures supplémentaires** : l'agent déclare et désigne le MAR qui les a demandées (ce MAR
      valide, la gestion tranche en secours) · la gestion peut aussi en ajouter, déjà validées,
      l'agent est notifié — 2026-08-24 (cf. `IADE.md` § 3 ter)
- [x] **Validation des heures sup depuis l'e-mail** (page de confirmation sans connexion,
      `api/hs-decision.js`) + **fenêtre de correction jusqu'à la fin du mois suivant**
      pour le MAR — 2026-08-24 (cf. `IADE.md` § 3 ter)
- [x] **Cumul mensuel + calendrier des heures sup** côté agent, repris dans « Aperçu compte IADE » — 2026-08-24
- [ ] ⚠️ **Exécuter `supabase/iade_compteur_conges.sql`** (compteur de congés, bloc
      « CONGES » du bulletin de paie). Déjà posé en production le 2026-10-09, mais
      **hors historique de migrations** (appliqué par `execute_sql`) : ce fichier est
      le seul enregistrement du schéma.
- [ ] ⚠️ **Exécuter `supabase/iade_heures_sup.sql`** sur un nouvel environnement
      (déjà appliqué en production : migrations `iade_heures_sup`,
      `iade_heures_sup_jeton_et_fenetre`, `iade_hs_decision_par_jeton`)
- [ ] **Redescente des congés et heures sup dans le planning Excel sur Dropbox** (cf. `IADE.md` § 11) :
      scripts prêts côté mini PC, reste le remote `rclone dropbox:` et le partage en lecture seule
- [x] Exigence **AAL2 déplacée dans la RLS** (`est_aal2()`, `acces_cabinet()`) ; comptes IADE dispensés de 2FA
- [ ] ⏳ **À FAIRE — Authentification Google (Mehdi)** : créer le client OAuth dans Google Cloud Console,
      puis coller Client ID + Secret dans Supabase → Authentication → Providers → Google.
      Procédure : `AUTH.md` § Étape 2 bis. **Le code est déjà en place** (boutons « Continuer avec Google »
      sur l'écran de connexion et sur l'invitation) ; tant que ce réglage n'est pas fait, le bouton
      répond « Connexion Google indisponible » et tout le reste fonctionne normalement.
- [x] **Notifications e-mail congés IADE** (pose/retrait → gestion ; décision → agent) — 2026-08-19 (cf. `IADE.md` § 9)
- [x] **Planning collé → récap gestion + sync agenda IADE (.ics)**, 100 % côté client — 2026-08-19 (cf. `IADE.md` § 10)
- [x] **Abonnement iCal vivant IADE** (flux `/api/agenda-iade`, cumul par mois, Apple/Google/Outlook) — 2026-08-19 (cf. `IADE.md` § 10 bis)
- [ ] ⚠️ **Exécuter `supabase/iade_agenda.sql`** dans Supabase (SQL Editor) pour activer l'abonnement IADE
- [ ] Désigner le gestionnaire IADE et inviter les agents (onglet « Comptes »)

---

## 10. Rappels pour l'assistant

- Répondre en **français**.
- Ne jamais demander de coller des données bancaires réelles dans le chat ; les lire localement depuis `~/partage/compta/` quand la tâche compta l'exige (§ 4).
- Sécurité **toujours côté serveur** (RLS + Vercel Functions), jamais uniquement front.
- Lire `AUTH.md` et `supabase/schema.sql` avant de toucher à l'auth ou à la DB.
- Rôles : `admin` (accès complet) / `user` (lecture seule) / **compte IADE** (`is_iade` : congés uniquement, cf. `IADE.md`).
- Rester dans la stack figée ; toute déviation se propose et se valide, ne s'impose pas.
- **Laisser le lint vert** : `npm run lint` à **0 problème** après chaque intervention (cf. §8).

---

## 11. Méthode de travail et communication

1. **Poser des questions, ne pas présumer.** Si quelque chose n'est pas clair, demander **avant d'écrire la moindre ligne**. Ne jamais faire de suppositions tacites sur l'intention, l'architecture ou les exigences. En cas d'exécution sans surveillance, choisir l'interprétation la plus raisonnable, poursuivre et **noter la supposition** plutôt que de bloquer le développement.
2. **Adapter la complexité au problème.** Implémenter la solution la plus simple pour les problèmes simples, des solutions plus élaborées pour les problèmes complexes. Éviter la sur-ingénierie et la flexibilité inutile.
3. **Ne pas toucher au code non lié**, mais **signaler** tout code défectueux ou toute anomalie de conception découverte, pour le traiter séparément.
4. **Signaler clairement les incertitudes.** En cas de doute, revenir au point 1. Si pertinent, mener une expérience simple, localisée et à faible risque, puis soumettre l'hypothèse et les résultats pour discussion. *La confiance sans certitude est plus nuisible que la reconnaissance d'une lacune.*
5. **Suggestions bienvenues.** Proposer une meilleure approche, ou une solution à impact durable plutôt qu'un simple changement tactique.
