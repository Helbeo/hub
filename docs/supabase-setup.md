# Projet Supabase `hub-dev` (région UE)

Deux projets sont prévus : `hub-dev` (tests, démo) et, plus tard, un projet de production.

**Règle : les tests ne visent jamais hub-dev ni la prod.** Ils tournent dans la CI sur une base locale jetable. Les scripts qui écrivent sur hub-dev (`npm run db:push:dev`, `demo:dev`, `auth:config:dev`) vérifient d'abord la cible (`npm run db:check-dev`) : `SUPABASE_ENV=dev` et identifiant du projet (`SUPABASE_PROJECT_REF`) cohérent avec l'URL et le projet lié par la CLI.

## Valeurs pour `.env.local`

| Variable | Où la trouver |
|---|---|
| `SUPABASE_PROJECT_REF` | adresse du tableau de bord : `supabase.com/dashboard/project/`**`xxxx`** |
| `NEXT_PUBLIC_SUPABASE_URL` | bouton **Connect**, ou **Project Settings → Data API** : `https://xxxx.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | **Project Settings → API Keys** : clé `sb_publishable_…` |
| `SUPABASE_SECRET_KEY` | **Project Settings → API Keys** : clé `sb_secret_…` |

La clé secrète ne va que dans `.env.local` (jamais commité) et dans les variables d'environnement Vercel ; jamais dans une variable `NEXT_PUBLIC_*`, un message ou une capture d'écran. Les jetons dont Claude a besoin sont demandés par formulaire sécurisé.

## Modifications de la base

Toute modification de la base passe par une migration versionnée dans `supabase/migrations/`, appliquée sur hub-dev avec `npm run db:push:dev`. **Jamais de modification manuelle dans l'interface Supabase**, sauf les réglages listés ci-dessous.

## Réglages manuels du tableau de bord

Exceptions assumées à la règle « tout par migration » : ces réglages ne sont pas dans la base et ne peuvent pas être faits par une migration. Chacun est noté ici, avec sa date et la tâche qui l'a introduit. En local et dans la CI, ils sont dans `supabase/config.toml`.

| Réglage | Où | Valeur | Équivalent local | Depuis |
|---|---|---|---|---|
| Schémas exposés par l'API | **Project Settings → Data API → Exposed schemas** (ou **Integrations → Data API → Settings**) | `platform`, `pronos` (P1, à ajouter avant `db:push:dev` de la migration 9) `jargo` (J1, à ajouter avant `db:push:dev` de la migration 12) `idees` (Boîte à idées, à ajouter avant la migration 27), `avantages` (brique « Mes avantages », à ajouter juste après la migration 26) `sondages` (à ajouter juste après la migration 28 : le schéma n'apparaît dans la liste qu'une fois créé) `annonces` (Petites annonces, à ajouter juste après la migration 29) `elus` (Vos élus et élections, à ajouter juste après la migration 31) `reunions` (Comptes rendus, à ajouter juste après la migration 33) `droits` (Vos droits, à ajouter juste après la migration 34) et `kollex` (Kollex, à ajouter juste après la migration 36) : **retirer `public`** (T1) et **`graphql_public`** (T3) | `[api] schemas` | T1, T3 (03/12/2026), P1 (05/12/2026), J1 (06/12/2026), migration 26, Sondages et Petites annonces (09/12/2026), Vos élus, Comptes rendus et Vos droits (10/12/2026), Kollex K1 (14/12/2026) |
| Chemin de recherche supplémentaire | même page, **Extra search path** | `extensions` uniquement : **retirer `public`** | `[api] extra_search_path` | T1 (03/12/2026) |

Ne jamais exposer `platform_private`, `pronos_private`, `jargo_private`, `idees_private`, `sondages_private` `annonces_private` ni `kollex_private` (fonctions d'aide RLS), `public` ni `graphql_public` ; ne pas activer l'extension `pg_graphql` (**Database → Extensions**) : le HUB n'utilise pas GraphQL.

Après chaque modification : **Save**, puis vérifier que l'appel à une table de `public` est refusé (l'API répond « Invalid schema: public »), de même pour `graphql_public`.

## Auth de hub-dev (T4, T6b, T6c)

En local et dans la CI, ces réglages sont dans `supabase/config.toml` (section `[auth]`) et `supabase/templates/connexion.html`.

### Appliqués par script : `npm run auth:config:dev` (T6c)

**Ne plus les saisir à la main** dans le tableau de bord : le script les applique par l'API d'administration Supabase (`PATCH /v1/projects/{ref}/config/auth`), après le même garde-fou que `demo:dev` (cible hub-dev uniquement), puis relit la config et affiche, réglage par réglage, l'attendu et l'obtenu. Le relancer après toute modification du modèle ou de son sujet.

| Réglage (tableau de bord) | Valeur | Source |
|---|---|---|
| **Authentication → URL Configuration → Site URL** | `https://hub.bressia.fr` | `scripts/lib/auth-config.mjs` |
| même page, **Redirect URLs** | `https://*.hub.bressia.fr/**`, `http://*.localhost:3000/**`, `http://localhost:3000/**` (et aucune autre) | `scripts/lib/auth-config.mjs` |
| **Authentication → Emails → Templates → Magic Link → Subject** | `Votre lien de connexion` | `supabase/config.toml`, `[auth.email.template.magic_link]` |
| même page, **Body** | le fichier `supabase/templates/connexion.html`, tel quel | même section, `content_path` |
| **Authentication → Sign In / Providers**, section *User Signups* → **Allow new users to sign up** | **désactivé** (`disable_signup = true`) | `scripts/lib/auth-config.mjs` (`APPLIQUES`), = `enable_signup = false` de `config.toml` |
| même page, fournisseur **Email** → **Email OTP Expiration** | `900` secondes (15 minutes) | même source, = `[auth.email] otp_expiry` |
| même page, fournisseur **Email** → **Email OTP Length** | `8` | même source, = `[auth.email] otp_length` |

Jeton : `SUPABASE_ACCESS_TOKEN` (dans `.env.local`, ou injecté par le proxy dans une session Claude), jeton Supabase à droits limités sur hub-dev, avec au moins **auth config** en lecture-écriture et **project settings** en lecture-écriture. Sans ces droits, l'API répond `HTTP 403 … Missing required permission(s)` et rien n'est modifié.

Plan gratuit : Supabase refuse la modification du modèle d'e-mail tant que son service d'envoi par défaut est utilisé (`HTTP 400 entitlement_required`, `auth.email_templates`). D'où le SMTP Brevo ci-dessous, qui doit être en place avant de lancer le script.

Inscriptions fermées (`disable_signup = true`) : elles n'empêchent ni la création de compte par le serveur (`auth.admin.createUser`, clé secrète), ni l'envoi du lien ou du code à un compte existant (`signInWithOtp` avec `shouldCreateUser: false`). Preuve : la CI tourne avec `enable_signup = false` et ses tests e2e créent des comptes par le serveur (`04-adhesion.spec.ts`, « domaine autorisé ») puis les connectent (`03-connexion.spec.ts`).

Pourquoi : sans ces réglages, Supabase envoie son modèle par défaut (anglais, sans code, lien `{{ .ConfirmationURL }}` qui consomme le jeton dès qu'un filtre anti-phishing l'ouvre) et remplace l'adresse de retour par la *Site URL*. Le lien de notre modèle renvoie vers `https://<cse>.hub.bressia.fr/auth/confirmer?token_hash=…&type=email` (`{{ .RedirectTo }}`), page qui ne consomme rien : la connexion a lieu au clic sur « Me connecter ». `{{ .RedirectTo }}` ne contient jamais de `?` (`emailRedirectTo()`, testé) ; le script refuse un modèle sans ce lien exact, sans code `{{ .Token }}`, ou avec `{{ .ConfirmationURL }}`. `*` ne couvre qu'un niveau (`demo-a`), jamais `x.demo-a`. `http://localhost:3000/**` sert au mode `?cse=` en dev ; la *Site URL* ne contient aucun CSE.

Un seul modèle suffit (T5b) : quand un salarié rejoint son CSE pour la première fois, le serveur crée son compte déjà confirmé, et il reçoit donc ce même modèle « Magic Link ». Les modèles « Confirm signup » et « Invite user » ne sont pas utilisés.

Vérification : le script affiche « ✅ tous conformes. » ; puis demander un lien sur `https://demo-a.hub.bressia.fr/connexion` : l'e-mail est en français, avec un code à 8 chiffres, et le bouton mène à `https://demo-a.hub.bressia.fr/auth/confirmer?token_hash=…`.

### Réglés à la main (vérifiés par le script, non modifiés)

| # | Où | Réglage | Valeur |
|---|---|---|---|
| 1 | **Authentication → Sign In / Providers**, fournisseur **Email** | **Enable Email provider** | activé |
| 2 | **Authentication → Emails → SMTP Settings** | **Enable Custom SMTP** | activé |
| 3 | même page | **Host** | `smtp-relay.brevo.com` (vérifié par le script) |
| 4 | même page | **Sender email** | `noreply@bressia.fr` (vérifié par le script) |
| 5 | même page | **Port**, **Username**, **Password**, **Sender name** | ceux du compte Brevo (clé SMTP Brevo : jamais dans le dépôt ni la conversation) |

**SMTP Brevo : réglage manuel, exception assumée (T6c, 05/12/2026).** Raison : le mot de passe SMTP est un secret qui doit être *déposé dans* la config de Supabase. Un secret réseau de l'environnement Claude ne fait qu'injecter un en-tête HTTP dans les requêtes sortantes : il ne peut pas servir de valeur dans le corps d'un `PATCH`, et le jeton ne doit jamais passer par la conversation. Lucas le saisit donc dans le tableau de bord ; le script vérifie seulement l'hôte et l'expéditeur, et n'envoie jamais aucun champ `smtp_*`. Le domaine `bressia.fr` doit être authentifié dans Brevo (SPF, DKIM) pour que les e-mails ne tombent pas en indésirables.

Ne rien changer d'autre : pas de fournisseur supplémentaire, pas de connexion anonyme (liste ci-dessous ; le script signale tout autre fournisseur actif).

## Scripts `*:dev` lancés depuis une session cloud de Claude

Concerne les scripts qui appellent l'API d'administration Supabase (`https://api.supabase.com`) : `npm run db:push:dev`, `module:dev`, `demo:dev` et `auth:config:dev`.

Dans une session cloud de Claude, le jeton Supabase n'est ni dans `.env.local` ni dans la conversation : c'est un **secret réseau** de l'environnement, que le proxy de la session ajoute lui-même à chaque requête vers `api.supabase.com`. L'environnement définit `SUPABASE_API_VIA_PROXY=1` : les scripts n'envoient alors aucun jeton (`scripts/lib/management-api.mjs`).

Mais le `fetch` de Node **n'utilise pas le proxy par défaut** (il ignore `HTTPS_PROXY`) : la requête part sans jeton et échoue. Contournement : lancer chaque script avec `NODE_USE_ENV_PROXY=1` (vérifié avec Node 22.23, la version de la session) :

```bash
NODE_USE_ENV_PROXY=1 npm run demo:dev -- --admin-email <adresse>
NODE_USE_ENV_PROXY=1 npm run auth:config:dev
```

L'avertissement `[UNDICI-EHPA] Warning: EnvHttpProxyAgent is experimental` est attendu et sans conséquence. Le garde-fou de cible (hub-dev uniquement) s'applique de la même façon. En cas de `HTTP 401`, le proxy envoie un jeton révoqué ; en cas de `HTTP 403 … missing_permissions`, il manque des droits au jeton : dans les deux cas, c'est le secret de l'environnement qu'il faut remplacer, jamais un jeton à coller dans la conversation.

Sur l'ordinateur de Lucas ou d'Antoine, rien de tout cela : `SUPABASE_ACCESS_TOKEN` est dans `.env.local`, sans `SUPABASE_API_VIA_PROXY` ni `NODE_USE_ENV_PROXY`.

## Méthodes de connexion qui doivent rester désactivées (T5c)

Les comptes créés par le serveur sont confirmés d'office (T5b) : la seule preuve que la personne possède l'adresse est l'ouverture de session par le lien ou le code reçu par e-mail. Toute autre méthode de connexion contournerait cette preuve. **Règle (`CLAUDE.md`) : aucune ne doit être activée sans revoir `join_org` et la création de compte par le serveur.** En local et dans la CI, `tests/unit/auth-config.test.ts` fait échouer le build si `supabase/config.toml` en active une.

À vérifier à la main sur hub-dev (**Authentication → Sign In / Providers**, et pages citées), après chaque changement de réglage Auth :

| Où | Réglage | Valeur attendue |
|---|---|---|
| **Sign In / Providers**, section *User Signups* | **Allow new users to sign up** | désactivé |
| même section | **Allow manual linking** | désactivé |
| même section | **Allow anonymous sign-ins** | désactivé |
| **Sign In / Providers**, fournisseur **Email** | **Enable Email provider** | **activé** (seule méthode permise) |
| **Sign In / Providers**, fournisseur **Phone** | **Enable Phone provider** | désactivé |
| **Sign In / Providers**, tous les fournisseurs OAuth : Apple, Azure (Microsoft), Bitbucket, Discord, Facebook, Figma, GitHub, GitLab, Google, Kakao, Keycloak, LinkedIn (OIDC), Notion, Slack (OIDC), Spotify, Twitch, Twitter / X, WorkOS, Zoom | **Enabled** | désactivé, pour chacun |
| **Sign In / Providers**, section *Web3 Wallet* : Solana, Ethereum | **Enabled** | désactivé |
| **Authentication → SSO** (SAML 2.0) | fournisseurs SSO | aucun |
| **Authentication → Third-party Auth** : Firebase, Auth0, AWS Cognito, Clerk, WorkOS | intégrations | aucune |
| **Authentication → Multi-Factor** | **Phone** | désactivé |
| **Authentication → OAuth Server** | serveur OAuth | désactivé |

**Mot de passe** : Supabase n'a pas d'interrupteur séparé (le fournisseur *Email* couvre lien, code et mot de passe). Le verrou est double : inscriptions fermées (ligne 1) et aucun mot de passe posé par le serveur (`createUser({ email, email_confirm: true })`, contrôlé par `tests/unit/adhesion.test.ts`). Un membre déjà connecté pourrait se choisir un mot de passe : sans danger, il a déjà prouvé qu'il possède l'adresse.

