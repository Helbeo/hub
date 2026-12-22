# Vercel : mise en ligne de dev sur hub.bressia.fr

Tout se fait dans le navigateur, sans outil à installer (adapté de `docs/vercel-setup.md` de Kollex).

## Comment ça marche (depuis T6b)

- **Une seule branche : `main`.** Chaque envoi sur `main` déclenche un build Vercel.
- **Mise en ligne seulement si la CI est verte** (« Deployment Checks », section 6). Vercel construit le déploiement tout de suite, mais ne le met sur `hub.bressia.fr` qu'une fois les trois tâches de la CI GitHub réussies. Sinon, la version précédente reste en ligne.
- Le projet sert `hub.bressia.fr` et tous les sous-domaines `*.hub.bressia.fr` : un sous-domaine par CSE (`demo-a.hub.bressia.fr`, `demo-b.hub.bressia.fr`…). `hub.bressia.fr` seul répond toujours « CSE introuvable » (404).
- `bressia.fr` et `www.bressia.fr` **ne servent pas le HUB** : ils sont réservés à une future vitrine.
- C'est la **version de dev** :
  - branchée sur la base **`hub-dev`**, avec des données fictives uniquement ;
  - pas de page d'accès par code (contrairement à Kollex) : on n'entre que par invitation, et il n'y a que des CSE de démo ;
  - fermée aux moteurs de recherche partout : `robots.txt` interdit tout, balise `noindex` dans les pages et en-tête `X-Robots-Tag`.
- **Un build qui échoue ne casse pas le site** : Vercel laisse en ligne le dernier déploiement réussi.
- Région des fonctions : Paris (`cdg1`), fixée par `vercel.json`.
- `bressia.fr` est **provisoire** : ce qu'il faudra changer le jour du domaine définitif est listé dans `docs/phases/plan-t6b.md`, section 6.

---

## 1. Vérifier les DNS de bressia.fr (avant tout)

Les serveurs DNS de `bressia.fr` ont été passés chez Vercel dans OVH, et DNSSEC a été désactivé. Pour vérifier que c'est bien pris en compte partout, sur Windows, ouvrir l'**Invite de commandes** (touche Windows, taper `cmd`, Entrée), puis :

```
nslookup -type=NS bressia.fr 8.8.8.8
```

Résultat attendu : deux lignes `nameserver = ns1.vercel-dns.com` et `nameserver = ns2.vercel-dns.com`, et aucun serveur `ovh.net`. Si un serveur OVH apparaît encore, attendre (jusqu'à 24 à 48 h) et recommencer.

```
nslookup -type=DS bressia.fr 8.8.8.8
```

Résultat attendu : **aucun enregistrement DS**. La réponse ne contient pas de ligne `DS` ; elle indique seulement la zone `fr` (`primary name server = …nic.fr`). Si une ligne DS apparaît, DNSSEC est encore actif chez OVH (*Domaines → bressia.fr → DNSSEC* : désactiver), sinon Vercel ne pourra pas émettre les certificats.

## 2. Créer le projet Vercel

1. Vercel → **Add New… → Project**.
2. **Import Git Repository** : choisir `Helbeo/hub`. S'il n'apparaît pas : **Adjust GitHub App Permissions** et autoriser ce dépôt.
3. **Framework Preset** : Next.js (détecté tout seul). Ne rien changer à *Build Command* ni à *Output Directory*.
4. **Avant de cliquer sur Deploy**, déplier **Environment Variables** et saisir les six variables de la section 4. Sans elles, le premier build échoue volontairement (section 5) ; ce n'est pas grave, mais il faudra le relancer.
5. **Deploy**.
6. Une fois le projet créé : **Settings → Git** : *Production Branch* = `main`. **Settings → Functions** : *Function Region* = *Paris, France (cdg1)* (déjà imposée par `vercel.json`).

## 3. Domaines

1. **Le domaine `bressia.fr` dans Vercel** (zone DNS gérée par Vercel) : page de l'équipe Vercel (pas du projet) → **Domains → Add** → `bressia.fr`. Vercel reconnaît ses propres serveurs DNS : la zone est gérée chez lui, **aucun enregistrement à saisir à la main**. Ne l'attacher à aucun projet.
2. **Sur le projet** : **Settings → Domains → Add Domain**.
   - `hub.bressia.fr`. Si Vercel propose d'ajouter aussi `www.hub.bressia.fr` ou une redirection : refuser.
   - Puis `*.hub.bressia.fr` (domaine générique : tous les CSE).
   - **Ne pas ajouter** `bressia.fr` ni `www.bressia.fr` au projet.
3. **Ce qu'il faut voir** :
   - en face de chacun des deux domaines : **Valid Configuration** (coche bleue). Quelques minutes peuvent être nécessaires, le temps que Vercel émette les certificats ;
   - le certificat du domaine générique est émis par Vercel grâce à ses serveurs DNS (impossible sans eux) ;
   - en ouvrant `https://demo-a.hub.bressia.fr` : le cadenas du navigateur est fermé ; en cliquant dessus, le certificat est valide et émis pour `*.hub.bressia.fr`.

## 4. Variables d'environnement (Production)

Projet Vercel → **Settings → Environment Variables**, environnement **Production**.

| Nom | Valeur | Secret ? |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://itwrbepkrkntpwwuvmit.supabase.co` (hub-dev) | Non (publique) |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | la clé `sb_publishable_…` de hub-dev (*Project Settings → API Keys*) | Non (publique) |
| `SUPABASE_ENV` | `dev` | Non |
| `ROOT_DOMAIN` | `hub.bressia.fr` (sans `https://`, sans `/`, sans port) | Non |
| `SUPABASE_SECRET_KEY` | la clé `sb_secret_…` de hub-dev (*Project Settings → API Keys*) | **Oui** : cocher **Sensitive** |
| `JOIN_ATTEMPT_SECRET` | clé aléatoire de **32 caractères au moins** (ci-dessous) | **Oui** : cocher **Sensitive** |

- **`JOIN_ATTEMPT_SECRET`** : clé de l'empreinte des adresses IP. Elle limite les demandes d'e-mail de connexion (20 par heure, par IP et par CSE) sans jamais garder l'IP elle-même. Pour la créer : un générateur de mots de passe (40 caractères), ou
  `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`.
  La changer remet seulement les compteurs à zéro.
- **Une variable modifiée ne s'applique qu'au prochain déploiement** : *Deployments* → **⋯** du dernier déploiement → **Redeploy**.

### Pourquoi le HUB a besoin de la clé secrète, contrairement à Kollex

Kollex créait ses comptes de démo par script, avec des mots de passe : en ligne, il n'avait besoin que de la clé publique.

Dans le HUB, les inscriptions publiques sont fermées et un compte ne naît que si `platform.can_join` l'autorise (domaine e-mail du CSE, invitation, code). C'est donc le **serveur** qui, avec la clé secrète :
- appelle `can_join` et `record_join_attempt` (réservées au serveur) ;
- crée le compte (`auth.admin.createUser`), déjà confirmé, sans mot de passe.

La clé ne quitte jamais le serveur : fichier `src/lib/supabase/admin.ts` marqué `server-only`, contrôle « aucune clé secrète côté navigateur » à chaque build, et test unitaire qui limite son usage à ces trois appels.

### Création du CSE sur l'ancien site Kollex (facultatif, décision du 09/12/2026)

Depuis K6, Kollex fonctionne dans le HUB (`/kollex`) : ces variables ne servent qu'à créer aussi le CSE sur l'ancien site kollex.fr, jusqu'à sa fermeture (K8).

Avec ces deux variables, « Nouveau client » avec la case **Kollex** crée aussi le CSE dans Kollex (même sous-domaine), sa « Collection de base » et le premier admin (rôle admin dès sa première connexion sur Kollex). Sans elles, rien n'y est créé et rien n'est affiché.

| Nom | Valeur | Secret ? |
|---|---|---|
| `KOLLEX_SUPABASE_URL` | l'URL du projet Supabase de **Kollex** (kollek-dev aujourd'hui), `https://<projet>.supabase.co` | Non |
| `KOLLEX_SECRET_KEY` | la clé `sb_secret_…` de **Kollex** (*projet Kollex → Project Settings → API Keys*) | **Oui** : cocher **Sensitive** |

La clé de Kollex n'est lue que par `src/lib/supabase/kollex.ts` (`server-only`, contrôlé à chaque build). Une URL identique à celle du HUB est refusée.

⚠️ **Ne jamais mettre sur Vercel** : le jeton d'accès Supabase (`SUPABASE_ACCESS_TOKEN`, réservé aux scripts), ni une clé secrète dans une variable `NEXT_PUBLIC_*`.

## 5. Ce que fait le build si une variable manque

En production, le build **échoue volontairement** (`scripts/check-server-secrets.mjs`) si l'une de ces variables manque ou a une forme anormale :

| Variable | Contrôle |
|---|---|
| `SUPABASE_SECRET_KEY` | présente, commence par `sb_secret_` |
| `JOIN_ATTEMPT_SECRET` | présente, 32 caractères au moins |
| `ROOT_DOMAIN` | un nom de domaine seul : `hub.bressia.fr` (pas de `https://`, de `/` ni de port) |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<projet>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | commence par `sb_publishable_` |
| `SUPABASE_ENV` | `dev` ou `prod` |

Pourquoi : une faute de frappe dans `ROOT_DOMAIN` donnerait sinon un site en ligne où tout est « CSE introuvable », et une clé absente un site où aucun e-mail de connexion ne part.

Le message du journal de build dit quelle variable corriger. Le dernier déploiement réussi reste en ligne.

**Relancer** : corriger la variable (section 4), puis *Deployments* → **⋯** du dernier déploiement → **Redeploy**.

Le build rejoue aussi les tests unitaires et le contrôle « aucune clé secrète côté navigateur ».

## 6. Ne mettre en ligne que si la CI est verte : « Deployment Checks »

Constat Kollex du 30/11 : Vercel met en ligne dès l'envoi, sans attendre la CI. Pour le HUB :

1. Attendre qu'au moins une exécution de la CI ait eu lieu depuis la création du projet Vercel : GitHub → `Helbeo/hub` → **Actions**.
2. Projet Vercel → **Settings → Deployment Checks** → **Add Checks**.
3. Sélectionner les trois vérifications de la CI, et elles seules :
   - « Lint, types, build » ;
   - « Tests de la base (pgTAP, RLS) » ;
   - « Tests navigateur (Playwright) ».
4. **Save**.
5. Vérifier aussi **Settings → Environments → Production** : l'attribution automatique du domaine de production est activée (réglage par défaut).

Effet :
- après chaque envoi sur `main`, Vercel construit le déploiement, puis attend la CI (environ 5 à 8 minutes) ;
- si les trois sont vertes, il passe en ligne sur `hub.bressia.fr` ;
- si l'une est rouge, il reste construit mais **n'est pas mis en ligne** : la version précédente continue d'être servie.

**Coût** : 0 €. La fonction est proposée à tout projet relié à GitHub (annonce Vercel : https://vercel.com/docs/deployment-checks).

**Si l'écran « Deployment Checks » n'existe pas sur ton offre** (repli, à me demander) :
- couper le déploiement automatique de `main` (`vercel.json` : `"git": { "deploymentEnabled": { "main": false } }`) ;
- ajouter à la CI une 4ᵉ tâche qui déploie avec la CLI Vercel, seulement après les trois autres ;
- il faut alors trois secrets GitHub, saisis par toi : `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`.

C'est gratuit aussi, mais il y a plus de pièces à entretenir.

## 7. Si un envoi sur `main` ne met pas hub.bressia.fr à jour

### 7.1 Le build a échoué

Signe : e-mail « Production deployment failed », ou ligne rouge *Error* dans **Deployments**.

Ouvrir le déploiement et lire le journal de build. Cause fréquente : une variable manquante ou mal saisie (section 5). La corriger, puis **Redeploy**.

### 7.2 Le build a réussi mais n'est pas en ligne

Signe : ligne *Ready* dans **Deployments**, mais sans le badge *Production* / *Current*.

C'est le cas attendu quand la CI est rouge (section 6) : GitHub → **Actions** → l'exécution du même commit. Ce n'est pas une panne : il faut corriger le test qui échoue.

### 7.3 Aucun déploiement n'a été créé : l'auteur du commit (constat Kollex, compte Hobby)

**Le constat** (Kollex, 24/11/2026) :
- le dépôt est **privé** et le compte Vercel est en **Hobby** ;
- les commits ont pour auteur `Claude <noreply@anthropic.com>`, qui n'est pas le titulaire du compte Vercel ;
- sur Hobby, Vercel peut refuser de construire un dépôt privé pour un commit dont l'auteur n'est pas le titulaire du compte (reconnu par l'adresse e-mail liée à son compte GitHub).

**Comment le reconnaître** :
- après un envoi sur `main`, **aucune nouvelle ligne** n'apparaît dans **Deployments** au bout de quelques minutes, alors que la CI GitHub, elle, a bien démarré ;
- ou une ligne apparaît avec l'état **Blocked** / **Canceled**, et un message qui parle de l'auteur du commit (« commit author », « Git author », « does not have access »…) ;
- sur GitHub, à côté du commit, la vérification « Vercel » est absente ou en échec avec ce même message ;
- à l'inverse, un **Redeploy** fait à la main, par toi, fonctionne : c'est la confirmation.

**Que faire** :
1. **Tout de suite** : mettre en ligne le dernier commit à la main. *Deployments* → **⋯** (en haut à droite) → **Create Deployment** → branche `main` (ou l'identifiant du commit, copié depuis GitHub) → **Create Deployment**.
   - Attention : **Redeploy** sur un ancien déploiement reconstruit **le même ancien commit**, pas le dernier.
   - Les Deployment Checks s'appliquent aussi à ce déploiement.
2. **Vérifier les réglages** dans **Settings → Git** :
   - dépôt `Helbeo/hub` connecté ;
   - *Production Branch* = `main` ;
   - **Ignored Build Step** sur **Automatic**.
3. **Solution durable**, à choisir ensemble (je ne change rien sans ton accord) :
   - le **déploiement par la CI** (repli de la section 6) : la CLI Vercel déploie avec ton jeton, quel que soit l'auteur du commit ;
   - ou des commits **à ton nom** (adresse liée à ton compte GitHub, mention « Co-Authored-By: Claude » gardée en bas du message). Ton adresse serait alors visible dans l'historique du dépôt ;
   - ou le passage en **Pro** (prévu de toute façon avant le premier CSE payant).

### 7.4 Revenir à une version précédente

Par exemple juste avant une démo : *Deployments* → déploiement qui marchait → **⋯** → **Promote to Production** (ou **Instant Rollback**).

## 8. Préversions

Sans objet aujourd'hui : il n'y a qu'une branche, `main`.

Si une autre branche est un jour envoyée, Vercel en fait une préversion :
- protégée par Vercel (seules les personnes connectées au compte peuvent l'ouvrir) ;
- les sous-domaines n'y fonctionnent pas : on choisit le CSE dans l'adresse (`?cse=demo-a`).

`?cse=` n'est accepté qu'avec `SUPABASE_ENV=dev`, et jamais en production (`VERCEL_ENV=production`), ce que des tests vérifient.

## 9. Plus tard

- **Offre Vercel** : Hobby interdit l'usage commercial. Passage en **Pro** (payant, par membre de l'équipe) avant le premier CSE payant.
- **Vraie production** : un projet Supabase de production, `SUPABASE_ENV=prod` ; `?cse=` reste coupé en production dans tous les cas.
- **Domaine définitif** : liste des changements dans `docs/phases/plan-t6b.md`, section 6.
