# Projet Supabase `hub-dev` (région UE)

Deux projets sont prévus : `hub-dev` (tests, démo) et, plus tard, un projet de production.

**Règle : les tests ne visent jamais hub-dev ni la prod.** Ils tournent dans la CI sur une base locale jetable. Les scripts qui écrivent sur hub-dev (`npm run db:push:dev`) vérifient d'abord la cible (`npm run db:check-dev`) : `SUPABASE_ENV=dev` et identifiant du projet (`SUPABASE_PROJECT_REF`) cohérent avec l'URL et le projet lié par la CLI.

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
| Schémas exposés par l'API | **Project Settings → Data API → Exposed schemas** (ou **Integrations → Data API → Settings**) | `platform` uniquement : **retirer `public`** (T1) et **`graphql_public`** (T3) | `[api] schemas` | T1, T3 (03/12/2026) |
| Chemin de recherche supplémentaire | même page, **Extra search path** | `extensions` uniquement : **retirer `public`** | `[api] extra_search_path` | T1 (03/12/2026) |

Ne jamais exposer `platform_private` (fonctions d'aide RLS), `public` ni `graphql_public` ; ne pas activer l'extension `pg_graphql` (**Database → Extensions**) : le HUB n'utilise pas GraphQL.

Après chaque modification : **Save**, puis vérifier que l'appel à une table de `public` est refusé (l'API répond « Invalid schema: public »), de même pour `graphql_public`.

## Auth de hub-dev (T4, T6b, réglages manuels)

À faire à la main dans le tableau de bord de hub-dev (ces réglages ne passent pas par une migration). En local et dans la CI, ils sont dans `supabase/config.toml` (section `[auth]`) et `supabase/templates/connexion.html`.

| # | Où | Réglage | Valeur |
|---|---|---|---|
| 1 | **Authentication → URL Configuration** | **Site URL** | `https://hub.bressia.fr` (T6b ; avant : `http://localhost:3000`) |
| 2 | même page, **Redirect URLs** → **Add URL** | adresses de retour autorisées | exactement deux lignes, et aucune autre : `https://*.hub.bressia.fr/**` (T6b) et `http://*.localhost:3000/**` |
| 3 | **Authentication → Sign In / Providers** (section *User Signups*) | **Allow new users to sign up** | **désactivé** |
| 4 | même page, fournisseur **Email** | **Enable Email provider** | activé |
| 5 | même page, fournisseur **Email** | **Email OTP Expiration** | `900` secondes (15 minutes) |
| 6 | même page, fournisseur **Email** | **Email OTP Length** | `6` |
| 7 | **Authentication → Emails → Templates → Magic Link** | **Subject** | `Votre lien de connexion` |
| 8 | même page | **Body** (onglet *Source*) | copie exacte du modèle ci-dessous, puis **Save** |

### Saisie exacte des lignes 1 et 2 (T6b, mise en ligne sur hub.bressia.fr)

1. **Authentication → URL Configuration**.
2. **Site URL** : effacer la valeur, saisir `https://hub.bressia.fr` (sans `/` final), **Save URL**.
3. **Redirect URLs** : **Add URL** → `https://*.hub.bressia.fr/**` → **Save URLs**.
4. Vérifier que la liste contient exactement ces deux lignes, et supprimer toute autre ligne (icône corbeille) :
   - `https://*.hub.bressia.fr/**`
   - `http://*.localhost:3000/**`

Pourquoi : le lien de l'e-mail renvoie vers `https://<cse>.hub.bressia.fr/auth/confirmer`. Supabase n'accepte cette adresse de retour que si elle correspond à une ligne de la liste ; sinon, il la remplace par la *Site URL*, qui répond « CSE introuvable ». `*` ne couvre qu'un niveau (`demo-a`), jamais `x.demo-a`. La *Site URL* ne sert qu'en dernier recours ; elle ne contient aucun CSE.

Ne rien changer d'autre : pas de fournisseur supplémentaire, pas de connexion anonyme (liste ci-dessous). Le service d'envoi intégré de Supabase reste utilisé (limité à quelques e-mails par heure, et uniquement vers les adresses des membres de l'équipe du projet) : le choix d'un service SMTP est une décision ouverte.

Le modèle est le même que `supabase/templates/connexion.html` (vérifié par `tests/unit/auth-rules.test.ts`). Le lien commence par `{{ .RedirectTo }}` : l'adresse de la page `/auth/confirmer` du CSE où la connexion a été demandée, qui ne contient jamais de paramètre.

Un seul modèle suffit (T5b) : quand un salarié rejoint son CSE pour la première fois, le serveur crée son compte déjà confirmé, et il reçoit donc ce même modèle « Magic Link ». Le modèle « Confirm signup » n'est pas utilisé : inutile de le modifier.

Modèle **Magic Link** (Body) :

```html
<!doctype html>
<html lang="fr">
  <body style="margin:0;padding:24px;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;color:#0a0a0a;background:#ffffff">
    <p style="margin:0 0 16px">Bonjour,</p>
    <p style="margin:0 0 16px">Pour vous connecter, ouvrez le lien ci-dessous puis cliquez sur « Me connecter » :</p>
    <p style="margin:0 0 24px"><a href="{{ .RedirectTo }}?token_hash={{ .TokenHash }}&amp;type=email" style="display:inline-block;padding:12px 20px;border-radius:8px;background:#0a0a0a;color:#ffffff;text-decoration:none;font-weight:600">Ouvrir la page de connexion</a></p>
    <p style="margin:0 0 8px">Vous pouvez aussi saisir ce code sur la page de connexion :</p>
    <p style="margin:0 0 24px;font-size:28px;font-weight:700;letter-spacing:6px">{{ .Token }}</p>
    <p style="margin:0;color:#737373;font-size:14px">Ce lien et ce code sont valables 15 minutes et ne servent qu'une fois. Si vous n'avez rien demandé, ignorez cet e-mail.</p>
  </body>
</html>
```

Vérification après **Save** : *Authentication → Emails → Templates → Magic Link → Preview* affiche « Ouvrir la page de connexion » et un code à 6 chiffres.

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

