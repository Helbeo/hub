# Plan — T4 : connexion par lien magique

> Réponse à `docs/phases/demande-t4.md`. Plan validé par Lucas le 03/12/2026, avec les ajouts A, B, C et les réponses ci-dessous.

## Statut : terminé (03/12/2026)

- `CLAUDE.md` : décisions de connexion reportées (section Architecture).
- Proxy : rafraîchissement de la session après la résolution du CSE (404/503 inchangés).
- `src/lib/session.ts` (`getSession` : `anonymous | no-org | wrong-org | ok`), `src/lib/session-state.ts`, `src/lib/auth-rules.ts`, `src/lib/connexion.ts`, `src/lib/supabase/cookies.ts`, `src/lib/supabase/otp.ts`.
- Pages : `/connexion` (e-mail puis code), `/auth/confirmer` (bouton), `/connexion/autre-cse`, accueil (« Connecté : nom (rôle) » ou « Se connecter »), déconnexion.
- Auth locale (`config.toml`, `supabase/templates/connexion.html`) et seed (membre et admin par CSE de démo, compte sans CSE).
- Tests : 41 unitaires, 162 pgTAP (inchangés), 18 Playwright. Captures des écrans clés en artefact CI.
- Aucune migration : rien à envoyer sur hub-dev ; réglages Auth manuels listés dans `docs/supabase-setup.md`.

## Fonctionnement

1. **`/connexion`, étape 1** : l'adresse est envoyée à `sendLoginEmail` (`src/lib/supabase/otp.ts`), qui appelle `signInWithOtp` avec `shouldCreateUser: false` et `emailRedirectTo = <origine>/auth/confirmer`. Message toujours identique : « Si un compte existe pour cette adresse, un e-mail vient d'être envoyé. » L'adresse est gardée 15 minutes dans le cookie `httpOnly` `hub_connexion_email`, pour l'étape 2 (jamais dans l'URL).
2. **E-mail** : un lien `{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=email` et le code `{{ .Token }}`, valables 15 minutes, une seule fois.
3. **Lien** : `/auth/confirmer` (GET) affiche seulement le bouton « Me connecter ». Le clic (Server Action, POST) appelle `verifyOtp({ token_hash, type: "email" })`.
4. **Code** : `/connexion?etape=code`, `verifyOtp({ email, token, type: "email" })`.
5. **Après la vérification** (`terminerConnexion`) : adhésion lue sous RLS.
   - `ok` → accueil ;
   - `wrong-org` → déconnexion locale, puis `/connexion/autre-cse?compte=<sous-domaine>` : « Votre compte appartient au CSE X » et lien vers `<x>.<domaine>/connexion` ;
   - `no-org` → déconnexion locale, puis « Connexion impossible avec ce compte. Contactez votre CSE. »
6. **Proxy** : pour un CSE existant uniquement, `createServerClient` + `getClaims` rafraîchit le jeton ; les cookies renouvelés sont recopiés dans la requête et la réponse ; l'en-tête `x-hub-cse` est conservé. Auth injoignable : la page s'affiche en visiteur non connecté.
7. **Déconnexion** : `signOut({ scope: "local" })` : seule la session de ce sous-domaine est fermée.

## Décisions

- **Pas de PKCE** : `@supabase/ssr` impose le flux PKCE à son client (option non modifiable). L'envoi passe donc par un client Supabase séparé, sans session ni stockage, en flux `implicit` : aucun « code verifier » n'est déposé dans le navigateur qui demande le lien. Le client de session (`@supabase/ssr`) sert seulement à vérifier (`verifyOtp`) et à poser le cookie. Prouvé par les tests « autre appareil » (ajout A).
- **Cookie de session** (`src/lib/supabase/cookies.ts`) : aucun `domain` (host-only), `path=/`, `httpOnly`, `sameSite=lax`, `secure` sauf si `SUPABASE_ENV=local`. Conséquence de `httpOnly` : aucun client Supabase ne peut lire la session dans le navigateur (à revoir si un module a besoin du temps réel).
- **Adresse de retour sans paramètre** (ajout B) : `emailRedirectTo()` (`src/lib/auth-rules.ts`) n'accepte qu'une origine `http(s)://hôte[:port]` et renvoie `<origine>/auth/confirmer`, sans `?` ni `#`. Tests unitaires : la fonction, le modèle d'e-mail (un seul lien, `{{ .RedirectTo }}?token_hash=…`), et le fait que `signInWithOtp` n'est appelé qu'à un seul endroit, avec `emailRedirectTo()`.
  - **T5 (invitations)** : le code d'invitation ne pourra **pas** passer par l'adresse de retour. Il passera par un cookie `httpOnly` court, comme l'adresse de l'étape 2.
- **Aucune énumération** : même message, même redirection, que le compte existe ou non ; les erreurs d'envoi (compte inconnu, limite atteinte) ne sont jamais montrées. L'écran « autre CSE » n'apparaît qu'après une vérification réussie (donc à la personne qui a reçu l'e-mail).
- **Paramètre `compte`** (et non `cse`) sur `/connexion/autre-cse` : `?cse=` sert déjà au choix du CSE en dev, il aurait changé de CSE en préversion. Seul un sous-domaine au bon format est accepté, et le nom est relu en base (`get_org_public`).
- **« Votre compte appartient au CSE X »** : vouvoiement partout. Si le nom commence déjà par « CSE » (« CSE Démo A »), le mot n'est pas doublé (`phraseAppartenance`).
- **Écran « autre CSE » pendant l'affichage d'une page** (session déjà ouverte sur ce sous-domaine) : une page ne peut pas effacer de cookie ; elle affiche le même écran avec un bouton « Me déconnecter ».
- **Couleur du CSE** : `branding.couleur` utilisée seulement au format `#rrggbb` (aucune injection CSS).
- **Aucune nouvelle fonction SQL** : un compte lit sa propre adhésion et son propre CSE avec les politiques RLS de T2. Advisors inchangés.
- **Auth locale** : inscriptions fermées (`enable_signup = false`), `otp_expiry = 900` (15 min, réponse 1), redirections `http://*.localhost:3000/**` et `http://*.localhost:3100/**`, limite d'envoi relevée **en local seulement** (100/h au lieu de 2/h).
- **Démarrage du serveur d'auth local** : il charge le modèle d'e-mail quelques secondes après son démarrage (le premier e-mail peut partir avec le modèle par défaut). Le `global-setup` Playwright envoie un e-mail de préchauffage et attend le bon sujet avant de lancer les tests.
- **Limite d'1 e-mail par seconde et par compte** (serveur d'auth) : l'aide de test espace les demandes successives pour une même adresse.

## Décisions ouvertes

- **Service d'envoi SMTP** pour les vrais utilisateurs (Resend, Brevo…) : le service intégré de Supabase suffit aux essais de Lucas sur hub-dev (réponse 4).
- **Domaine définitif et Site URL** : provisoires (`http://localhost:3000`) jusqu'au déploiement (T6).

## À venir

- **T5 (invitations)** : code d'invitation par cookie `httpOnly` court (voir ajout B). Les comptes invités dont l'e-mail n'est pas encore confirmé recevront le modèle « Confirm signup » de Supabase : à aligner sur celui-ci à ce moment.
- **T6 (déploiement Vercel)** : script de démo pour hub-dev (CSE et comptes de test, avec les droits `service_role` nécessaires), domaine réel dans Site URL et Redirect URLs (réponse 3). D'ici là, hub-dev n'a ni CSE ni compte : la vérification de T4 se fait en local et dans la CI.

## Impact

- **Isolation entre CSE** : aucune modification de la base. Le cookie de session d'un CSE n'est jamais envoyé à un autre sous-domaine (test Playwright). Choisir un CSE ne donne aucun droit : l'écran « autre CSE » repose sur la RLS de T2.
- **Migration de Kollex** : `/login` et `/auth/callback` (flux PKCE, `exchangeCodeForSession`) sont remplacés par `/connexion` et `/auth/confirmer` (`verifyOtp` par `token_hash` ou code). Les comptes `auth.users` sont les mêmes. Le modèle d'e-mail de Kollex (lien vers l'API Supabase) devra être remplacé par celui-ci.

## Tests

- **Unitaires** (41) :
  - `session-state.test.ts` : `anonymous`, `no-org` (sans adhésion, CSE illisible, adhésion d'un autre compte), `wrong-org`, `ok` (membre et admin) ;
  - `auth-rules.test.ts` : adresse de retour sans paramètre, modèle d'e-mail et sa copie dans `docs/supabase-setup.md`, envoi unique par `sendLoginEmail`, e-mail, code, `token_hash`, couleur, rôle, phrase « autre CSE », lien vers le CSE du compte (production, local, préversion).
- **pgTAP** : inchangés (162), verts avec le nouveau seed.
- **Playwright** (`tests/e2e/03-connexion.spec.ts`, Mailpit) :
  - lien puis bouton ; code ; code faux refusé ;
  - lien ouvert sans clic (par un « filtre » et par la personne) : toujours déconnecté, puis le clic connecte ; le lien ne sert qu'une fois ;
  - **autre appareil (ajout A)** : lien demandé dans un navigateur, ouvert et cliqué dans un autre aux cookies vides → connecté ; aucun cookie « code verifier » chez le premier. Code saisi dans un autre navigateur qui n'a reçu que le cookie de l'adresse → connecté ;
  - adresse inconnue : même message, aucun e-mail ;
  - membre de demo-a sur demo-b : « Votre compte appartient au CSE Démo A », lien vers `demo-a…/connexion`, déconnecté sur demo-b ;
  - compte sans CSE : message neutre, déconnecté ;
  - cookie de session `httpOnly`, `SameSite=Lax`, domaine `demo-a.localhost` (host-only), non envoyé à demo-b ; déconnexion sur demo-b sans fermer la session de demo-a.
- **Captures (ajout C)** : `01-connexion-etape-1-email`, `02-connexion-etape-2-code`, `03-auth-confirmer`, `04-accueil-connecte`, `05-autre-cse`, publiées par la CI dans l'artefact **`captures-ecrans`** à chaque exécution, même quand les tests passent.

## Application sur hub-dev

- Aucune migration en T4 : `db:push:dev` n'a rien à envoyer.
- Advisors Supabase de hub-dev : **sécurité : 0028 et 0029 sur `get_org_public` uniquement** (exceptions voulues de T3) ; **performance : aucune alerte**.
- **Réglages Auth à faire par Lucas** : liste exacte dans `docs/supabase-setup.md`, section « Auth de hub-dev ». Plus le retrait de `graphql_public` (T3) s'il n'est pas encore fait.

## Vérification manuelle

### 1. Captures de la CI

GitHub → dépôt `Helbeo/hub` → onglet **Actions** → exécution « CI » du dernier commit → en bas de la page **Summary**, section **Artifacts** → **captures-ecrans** (fichier zip). Vérifier :

| Capture | Attendu |
|---|---|
| `01-connexion-etape-1-email.png` | nom du CSE et trait à sa couleur, champ « Adresse e-mail », bouton « Recevoir un lien de connexion » |
| `02-connexion-etape-2-code.png` | « Si un compte existe pour cette adresse, un e-mail vient d'être envoyé… », champ du code, « Me connecter », « Utiliser une autre adresse » |
| `03-auth-confirmer.png` | « Pour terminer la connexion à CSE Démo A… » et le bouton « Me connecter » |
| `04-accueil-connecte.png` | « Connecté : Membre Démo A (membre) », bouton « Me déconnecter » |
| `05-autre-cse.png` | sur CSE Démo B (vert) : « Votre compte appartient au CSE Démo A », bouton « Aller sur l'espace de CSE Démo A » |

### 2. Réglages Auth de hub-dev

Faire les réglages de `docs/supabase-setup.md` (section « Auth de hub-dev »), puis **Authentication → Emails → Templates → Magic Link → Preview** : le bouton « Ouvrir la page de connexion » et un code s'affichent. Le parcours complet sur hub-dev sera possible en T6 (CSE et comptes de démo).
