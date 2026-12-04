# Plan — T5b : parcours d'adhésion côté salarié

> Réponse à `docs/phases/demande-t5b.md`. Plan validé par Lucas le 04/12/2026 (réponses enregistrées dans la demande), avec un changement découvert pendant la réalisation : voir « Comptes créés déjà confirmés ».

## Statut : terminé (04/12/2026)

## Deux blocages relevés dans la demande

### 1. `can_join` et `record_join_attempt` étaient inaccessibles → migration 5

L'application appelle la base par l'API Supabase (PostgREST), qui n'appelle que les fonctions des schémas exposés : `platform` seulement. T5a les avait placées dans `platform_private` (jamais exposé) : erreur de T5a.

- Migration `20261205000005_server_functions.sql` : les deux fonctions sont **déplacées** dans `platform` (`alter function … set schema platform`). Même code, mêmes droits (`service_role` seul). `service_role` perd son `USAGE` sur `platform_private`. `join_attempts`, `join_code_failures` et `join_right` restent dans `platform_private`.
- Règle de `CLAUDE.md` précisée (réponse 2) : `platform_private` = fonctions jamais appelées par l'API (aide RLS, internes) et tables internes ; `platform` = toute fonction appelée par l'API, y compris celles réservées à `service_role`.
- Nouveau test (`20_org_public`) : liste fermée des fonctions de `platform` exécutables par `service_role` seul = `can_join`, `record_join_attempt` ; et ni `anon` ni `authenticated` ne les exécutent.
- Advisors : inchangés (0028/0029 ne concernent que `anon` et `authenticated`).

### 2. Les inscriptions sont fermées → le serveur crée le compte (option B)

`shouldCreateUser: true` est refusé quand les inscriptions sont fermées. Option B validée : le serveur crée le compte lui-même (`auth.admin.createUser`), **seulement si `can_join` a répondu oui**, puis envoie l'e-mail habituel (`shouldCreateUser: false`, inchangé depuis T4).

- Adresse déjà connue (erreur `email_exists`) : on continue normalement avec l'envoi, sans comportement ni délai différent (réponse 1).

### Comptes créés déjà confirmés (changement par rapport au plan)

Le plan prévoyait de créer le compte avec une adresse **non confirmée**, confirmée ensuite par le lien ou le code. Les tests Playwright ont montré que c'est impossible : quand les inscriptions sont fermées, Supabase refuse **tout** e-mail de connexion à un compte non confirmé (`signup_disabled`), car il le traite comme une inscription.

Le compte est donc créé **avec l'adresse marquée confirmée** (`email_confirm: true`). La sécurité ne baisse pas :

- il n'existe aucun mot de passe : la seule façon d'ouvrir une session est le lien ou le code envoyé à cette adresse. La possession de la boîte est donc prouvée avant tout accès, comme avant ;
- `join_org` n'agit que pour une session ouverte : un compte créé mais jamais connecté ne rejoint aucun CSE ;
- le compte n'est créé que si `can_join` l'autorise (domaine, invitation nominative ou code valide), sous la limite d'essais.

Conséquences :

- le modèle « Confirm signup » n'est **pas utilisé** : un nouveau compte reçoit le modèle « Magic Link » habituel. Je l'avais ajouté à `config.toml` et à `docs/supabase-setup.md` (réponse 1). Je l'ai **retiré**, pour ne pas laisser de réglage sans effet. Un test unitaire vérifie qu'il n'est pas configuré ;
- **à retenir** : un compte non confirmé, créé autrement (Studio, ancien essai), ne peut pas recevoir d'e-mail de connexion. Il n'y en a aucun sur hub-dev ;
- **note pour T6** (réponse 1, adaptée) : purge pg_cron des comptes **créés par le serveur, sans adhésion, jamais connectés** (`last_sign_in_at` vide) de plus de 7 jours. Le critère « non confirmé » ne s'applique plus, puisque ces comptes sont confirmés dès leur création.

## Fonctionnement

### 1. Client serveur `src/lib/supabase/admin.ts`

- `import "server-only"` (paquet `server-only`) ; lit `SUPABASE_SECRET_KEY` ; schéma `platform` ; sans session ni stockage. Le client n'est pas exporté.
- Trois fonctions exportées, et seulement celles-là : `canJoin` (`platform.can_join`), `recordJoinAttempt` (`platform.record_join_attempt`), `createPendingAccount` (`auth.admin.createUser`).
- Importé uniquement par l'action serveur de `/connexion` (test unitaire).
- **`check-client-bundle`** :
  - la clé secrète et `service_role` ne sont autorisés que dans `admin.ts`, qui doit contenir `import "server-only"` et son marqueur ;
  - le marqueur du module (`hub-admin-serveur-uniquement`, une chaîne utilisée par le code, donc conservée à la minification) ne doit apparaître dans aucun fichier de `.next/static`.
- **Preuve en le cassant** (en local, non commité, puis tout remis en état) :

  | Essai | Résultat |
  |---|---|
  | `admin.ts` importé par un composant `"use client"` affiché sur l'accueil | `npm run build` échoue dès les tests unitaires (importeur non autorisé), et `next build` seul échoue : « 'server-only' cannot be imported from a Client Component module » |
  | même import, `server-only` retiré | `next build` passe, mais `check-client-bundle` échoue : « admin.ts doit contenir import "server-only" » et « .next/static/chunks/….js contient le module src/lib/supabase/admin.ts » |
  | `NEXT_PUBLIC_FUITE` = la clé secrète, affichée par un composant navigateur | `check-client-bundle` échoue : variable publique contenant une clé secrète, clé « sb_secret_… » et valeur de `SUPABASE_SECRET_KEY` dans un fichier de `.next/static` |

### 2. Contrôle des secrets au build (réponse 4)

`scripts/check-server-secrets.mjs`, en tête de `npm run build` (sur le modèle de `check-site-access.mjs` de Kollex). En **production Vercel** (`VERCEL_ENV=production`), le build échoue si `SUPABASE_SECRET_KEY` manque, si `JOIN_ATTEMPT_SECRET` manque, ou si elle fait moins de 32 caractères (espaces non comptés) : le déploiement précédent reste en ligne. Hors production : simple avertissement (le script lit l'environnement du build, pas `.env.local`).
Tests unitaires : le script est lancé avec 8 environnements différents (production valide, sans clé, sans secret, secret de 31 caractères, 31 caractères entourés d'espaces ; préversion, développement, rien).

### 3. `/rejoindre?code=XXXX-XXXX`

Code normalisé (majuscules, espaces retirés) et validé sur l'alphabet de la base (`^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$`). Valide : cookie `hub_invitation`, `httpOnly`, host-only, `sameSite=lax`, `secure` hors local, 30 minutes, puis `/connexion` (« Invitation reçue : saisissez votre adresse e-mail pour continuer. »). Invalide : cookie effacé, « Lien d'invitation invalide. Vérifiez le lien reçu de votre CSE. ». La validité réelle du code n'est jamais révélée à ce stade. Le code ne passe jamais par l'adresse de retour de l'e-mail.

### 4. `/connexion`, étape 1

1. `JOIN_ATTEMPT_SECRET` absente → aucun e-mail, message dans le journal du serveur (réponse 4).
2. Empreinte = `HMAC-SHA256(IP, JOIN_ATTEMPT_SECRET)` en hexadécimal ; IP = 1re valeur de `x-forwarded-for`, sinon `x-real-ip`, sinon « inconnue ». `record_join_attempt` → plus de 20 essais dans l'heure (même IP, même CSE) : rien d'autre n'est fait.
3. `can_join(sous-domaine, e-mail, code du cookie)` : oui → compte créé s'il n'existe pas, puis e-mail ; non → e-mail seulement si le compte existe.
4. Dans tous les cas : même message, même redirection, et **au moins 1,5 s** de temps de réponse. Une erreur (base injoignable) donne la même réponse, avec un journal serveur sans l'adresse.

**IP et confiance** : sur Vercel, `x-forwarded-for` est écrit par Vercel. Hors Vercel, Next.js conserve l'en-tête envoyé par le client (`??=`) : c'est ce qui permet aux tests de simuler des IP. À revérifier au déploiement (T6).

### 5. `/bienvenue`

- Après la vérification de l'e-mail, compte sans CSE → `/bienvenue`, session gardée. Accueil d'un compte sans CSE → `/bienvenue`. `wrong-org` : inchangé.
- Nom affiché prérempli avec la règle de `join_org`. La version TypeScript (`defaultDisplayName`) a été comparée à Postgres sur 10 exemples (points, tirets bas, tirets, apostrophe, chiffres, accents, majuscules, partie locale vide, plus de 60 caractères) : identiques, et figés dans un test unitaire.
- « Rejoindre <CSE> » → `join_org(nom, sous-domaine, code du cookie)` avec la session du compte, puis cookie effacé :
  - succès → accueil ;
  - nom invalide → reste sur `/bienvenue` avec le message, sans déconnexion (réponse 3) ;
  - `invalid_code` → « Code d'invitation invalide, expiré ou déjà utilisé. Demandez un nouveau lien à votre CSE. », déconnexion locale ;
  - refus → message de `join_org` (« Votre adresse ne permet pas de rejoindre ce CSE… », « Trop de codes erronés… »), sinon « Impossible de rejoindre ce CSE pour le moment… », déconnexion locale. Le message est désigné par une clé fixe dans l'adresse, jamais par son texte.

### 6. Accueil

Rôle admin → lien « Administration » (`/administration`, 404 jusqu'à 5c).

### 7. Seed local

`demo-a` accepte `@demo-a.test` (déjà le cas). `demo-b` : invitation nominative `invite@exterieur.test`, codes `DEMB-2345` (tests) et `DEMB-6789` (vérification manuelle), 30 jours.

## Tests

- **pgTAP** : 348 (migration 5 : `01_schema`, `10_isolation`, `20_org_public`, `25_invitations` mis à jour).
- **Unitaires** : 52 (11 nouveaux dans `adhesion.test.ts`), lancés à chaque build.
- **Playwright** : 26 (8 nouveaux dans `04-adhesion.spec.ts`, 2 adaptés dans `03-connexion.spec.ts`). Chaque test d'adhésion simule sa propre IP :
  - domaine (lien + bouton, délai ≥ 1,5 s, nom prérempli, `06-bienvenue`) ;
  - code (`/rejoindre`, cookie vérifié : `httpOnly`, `Lax`, host-only, 30 min ; code absent de l'e-mail ; nom personnalisé « Camille Invitée » ; cookie effacé) ;
  - invitation nominative (nom de 61 caractères refusé sur place, toujours connecté, puis accepté) ;
  - adresse non autorisée (même délai, aucun e-mail ; code faux : aucun e-mail non plus) ;
  - 20e essai : e-mail ; 21e : aucun ; même IP sur un autre CSE et autre IP : e-mail ;
  - code faux pour un compte existant sans CSE → « code invalide », déconnecté ;
  - `/rejoindre` mal formé (4 cas) → message, aucun cookie ;
  - lien « Administration » pour l'admin, absent pour le membre ;
  - T4 adaptés : l'adresse inconnue est désormais hors domaine (`@ailleurs.test`) ; le compte sans CSE passe par `/bienvenue` puis est refusé (`07-adhesion-refusee`).
- Les invitations du seed ne servent qu'une fois et les essais sont gardés une heure : en local, `npm run db:reset` avant de relancer les tests (la CI repart toujours d'une base neuve).

## Application sur hub-dev

- CI verte sur `b86b999` (lint, types, build, pgTAP, Playwright).
- Migration `20261205000005_server_functions.sql` appliquée par `npm run db:push:dev` (essai à blanc d'abord : cible hub-dev vérifiée, une seule migration, `seed.sql` jamais envoyé).
- Contrôle en lecture sur hub-dev : `platform.can_join` et `platform.record_join_attempt` exécutables par `service_role` seulement (ni `anon` ni `authenticated`) ; `service_role` n'a pas d'accès à `platform_private`.
- Advisors sécurité : les 5 avertissements voulus, rien d'autre (`get_org_public` pour `anon` et `authenticated` ; `join_org`, `create_invitation`, `revoke_invitation` pour `authenticated`). Performance : 10 INFO « index inutilisé » (base vide, attendu).

## Impact

- **Isolation entre CSE** : aucune nouvelle donnée lisible. Le cookie d'invitation est propre au sous-domaine ; un code d'un autre CSE est refusé par `join_org` et `can_join` (T5a). La limite d'essais est comptée par CSE.
- **Migration de Kollex** : ses comptes existent et sont membres, ce parcours ne les concerne pas. Ses liens d'invitation devront pointer vers `/rejoindre?code=…`.

## Décisions ouvertes et à venir

- **T6** : `SUPABASE_SECRET_KEY` et `JOIN_ATTEMPT_SECRET` (32 caractères minimum) dans Vercel, sinon le build de production échoue ; revérifier la provenance de `x-forwarded-for` sur le domaine réel ; purge pg_cron des comptes créés par le serveur, sans adhésion et jamais connectés, de plus de 7 jours ; avec la durée de conservation du journal et la purge planifiée des essais (T5a).
- **SMTP** : non décidé ; aucun e-mail d'invitation n'est envoyé, l'admin transmettra le lien lui-même (5c).

## Vérification manuelle

1. **Captures de la CI** : sur GitHub, onglet Actions, dernier passage, artefact des captures : `06-bienvenue` (nom affiché proposé, bouton « Rejoindre CSE Démo A ») et `07-adhesion-refusee` (message de refus sur `/connexion`, plus de session).
2. **En local** (`npm run db:reset`, puis `npm run dev`, Mailpit sur http://127.0.0.1:54324) :
   - http://demo-a.localhost:3000/connexion, adresse `prenom.nom@demo-a.test` → e-mail reçu → « Me connecter » → `/bienvenue` propose « Prenom Nom » → « Rejoindre » → accueil, « membre » ;
   - http://demo-b.localhost:3000/rejoindre?code=DEMB-6789 → « Invitation reçue » → n'importe quelle adresse → code à 6 chiffres → `/bienvenue` → nom de votre choix → membre de demo-b ; l'adresse du navigateur et le lien de l'e-mail ne contiennent jamais le code ;
   - demo-b, adresse `invite@exterieur.test` (invitation nominative) → membre de demo-b ;
   - demo-a, adresse `quelquun@ailleurs.test` → même message, aucun e-mail dans Mailpit ;
   - connecté avec `admin@demo-a.test` → lien « Administration » sur l'accueil (la page arrive en 5c).
