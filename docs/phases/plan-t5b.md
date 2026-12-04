# Plan — T5b : parcours d'adhésion côté salarié

> Réponse à `docs/phases/demande-t5b.md`. **Plan proposé, en attente de validation par Lucas.**

## Deux blocages dans la demande, et ce que je propose

### Blocage 1 — `can_join` et `record_join_attempt` ne sont pas appelables par l'application → **une migration est nécessaire**

L'application parle à la base par l'API Supabase (PostgREST). Celle-ci n'appelle que des fonctions des **schémas exposés** : seulement `platform`. Or T5a a placé `can_join` et `record_join_attempt` dans `platform_private`, qui n'est jamais exposé (règle de `CLAUDE.md`, contrôlée à chaque lint). Même avec la clé secrète, `supabase.rpc("can_join")` répond « fonction introuvable ».

C'est une erreur de T5a : la règle de `CLAUDE.md` dit « fonction appelée par l'app (RPC) → `platform` » ; `platform_private` est réservé aux aides RLS et aux fonctions internes. Je ne l'avais pas relevée.

**Proposition** : migration `20261205000005_server_functions.sql`, qui **déplace** les deux fonctions dans `platform` (`alter function … set schema platform`). Rien d'autre ne change : même code, mêmes droits (`service_role` seul), `anon` et `authenticated` toujours refusés. `service_role` perd son `USAGE` sur `platform_private`, devenu inutile. Les advisors ne bougent pas : 0028/0029 ne concernent que `anon` et `authenticated`. Les tests pgTAP sont mis à jour : les listes fermées et les droits de `service_role`, qui exécute exactement `platform.can_join` et `platform.record_join_attempt`, et rien dans `platform_private`.

Autres solutions écartées : exposer `platform_private` (interdit) ; une connexion Postgres directe depuis Vercel (un secret de plus, et la gestion des connexions).

### Blocage 2 — `shouldCreateUser: true` est refusé : les inscriptions sont fermées

Depuis T4, les inscriptions publiques sont désactivées (`enable_signup = false` en local, réglage identique demandé sur hub-dev). Supabase refuse alors `signInWithOtp` avec `shouldCreateUser: true` (« Signups not allowed for otp ») : aucun nouveau salarié ne recevrait d'e-mail.

Deux possibilités :

- **A. Rouvrir les inscriptions.** N'importe qui peut alors créer des comptes directement par l'API publique de Supabase, avec la clé publique, en **contournant** `can_join` et la limite d'essais. `join_org` les empêche quand même d'entrer dans un CSE. Mais `auth.users` se remplit de comptes inutiles, et chacun d'eux déclenche l'envoi d'un e-mail (spam, quota du service d'envoi).
- **B. (recommandé) Garder les inscriptions fermées.** Le serveur crée le compte lui-même, **seulement si `can_join` a répondu oui** : `auth.admin.createUser({ email })`, avec la clé secrète, adresse **non confirmée**. Il envoie ensuite l'e-mail habituel (`shouldCreateUser: false`). C'est la vérification de l'e-mail (lien ou code) qui confirme l'adresse : `join_org` continue d'exiger une adresse vérifiée. La décision « oui, ce compte peut être créé » reste à un seul endroit, côté serveur.
  - Conséquence : le client `admin.ts` sert à **trois** appels (`can_join`, `record_join_attempt`, `auth.admin.createUser`) au lieu de deux.
  - Conséquence : un compte tout juste créé n'est pas encore confirmé, et Supabase lui envoie le modèle « **Confirm signup** » au lieu de « Magic Link » (prévu dans `plan-t4.md`). Je l'aligne sur le modèle de connexion (même lien `/auth/confirmer?token_hash=…`, même code) dans `config.toml`. Tu devras faire le même réglage sur hub-dev (ajouté à `docs/supabase-setup.md`).

## Fonctionnement prévu (avec B)

### 1. Client serveur `src/lib/supabase/admin.ts`

- `import "server-only"` (paquet `server-only` ajouté) : tout import depuis un composant navigateur fait échouer le build.
- Lit `SUPABASE_SECRET_KEY` (jamais `NEXT_PUBLIC_`), schéma `platform`, sans session ni stockage.
- N'exporte que trois fonctions : `canJoin(…)`, `recordJoinAttempt(…)`, `createPendingAccount(email)`. Le client lui-même n'est pas exporté.
- `check-client-bundle` :
  - règle 2 assouplie : `SUPABASE_SECRET_KEY` et `service_role` sont autorisés **uniquement** dans `src/lib/supabase/admin.ts`, qui doit contenir `import "server-only"` ;
  - règle 3 renforcée : un marqueur propre au module (texte unique) ne doit apparaître dans aucun fichier de `.next/static`.
- **Preuve en le cassant** (une fois, en local, non commité) : (1) import de `admin.ts` dans un composant `"use client"` → le build échoue ; (2) `server-only` retiré et module importé côté navigateur → `check-client-bundle` échoue sur le marqueur ; (3) variable `NEXT_PUBLIC_…` contenant la clé → échec. Résultats notés dans ce plan.

### 2. `/rejoindre?code=XXXX-XXXX`

- Route serveur (GET). Code normalisé (majuscules, espaces retirés) puis validé : `^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$` (alphabet de T5a).
- Valide : cookie `hub_invitation` (code), `httpOnly`, host-only (propre au sous-domaine), `sameSite=lax`, `secure` hors local, **30 min**, puis redirection vers `/connexion`. Invalide : pas de cookie, `/connexion?erreur=invitation` (« Lien d'invitation invalide. Vérifiez le lien reçu. »).
- La validité réelle du code n'est **pas** révélée à ce moment : elle n'est connue qu'après la vérification de l'adresse.
- Sur `/connexion`, quand le cookie existe : « Invitation reçue : saisissez votre adresse pour continuer. »
- Le code ne passe jamais dans l'adresse de retour de l'e-mail : test unitaire existant (T4) conservé.

### 3. `/connexion`, étape 1 (`demanderConnexion`)

1. **Empreinte** : IP = 1re valeur de `x-forwarded-for`, sinon `x-real-ip`, sinon `inconnue` ; `HMAC-SHA256(IP, JOIN_ATTEMPT_SECRET)` en hexadécimal (64 caractères, format exigé par la base).
2. `record_join_attempt(empreinte, sous-domaine)` → nombre d'essais dans l'heure. **Au-delà de 20** : aucun e-mail, rien d'autre n'est fait.
3. Sinon `can_join(sous-domaine, e-mail, code du cookie)` :
   - **oui** → `createPendingAccount(email)` (sans effet si le compte existe déjà), puis l'e-mail ;
   - **non** → l'e-mail seulement s'il existe déjà un compte (`shouldCreateUser: false`, comme T4).
4. **Même réponse dans tous les cas** (cookie de l'adresse, redirection vers l'étape 2, même message), avec un **temps de réponse plancher** de 1,5 s. Chaque demande attend au moins ce délai, quel que soit le chemin suivi : le temps de réponse ne trahit pas le cas (compte créé ou non, essai bloqué). Erreurs (base injoignable…) : même réponse, journal serveur sans l'adresse.
- La décision est une fonction pure, testée seule : `decideEnvoi({ essais, limite: 20, peutRejoindre })` → `{ envoyer, creerCompte }`.
- **`JOIN_ATTEMPT_SECRET`** : `.env.example`, `.env.local` de la CI (valeur de test). S'il manque, **rien n'est envoyé** (journal serveur explicite). On refuse donc par défaut plutôt que de laisser passer sans limite. À mettre sur Vercel en T6, avec `SUPABASE_SECRET_KEY`.
- **IP et confiance** : sur Vercel, `x-forwarded-for` est écrit par Vercel lui-même, le client ne peut pas le fausser. Hors Vercel (en local, par exemple), l'en-tête envoyé par le client est conservé par Next : c'est ce qui permet aux tests de simuler des IP différentes. Noté pour le déploiement (T6).

### 4. `/bienvenue`

- Fin de connexion (`terminerConnexion`) : `no-org` → **`/bienvenue`**, la session est gardée (T4 : déconnexion). `ok` et `wrong-org` : inchangés. L'accueil d'un compte `no-org` redirige aussi vers `/bienvenue`.
- Page : « Bienvenue sur l'espace de <CSE> », champ « Nom affiché » prérempli avec la règle de `join_org` (partie locale de l'adresse : `marie.dupont` → « Marie Dupont », reprise en TypeScript et testée contre les mêmes exemples que pgTAP), bouton « Rejoindre <CSE> ».
- Action : `join_org(nom, sous-domaine, code du cookie)` avec le client de session (`authenticated`), puis cookie d'invitation effacé.
  - `joined` ou `member` → accueil ;
  - `invalid_code` → « Code d'invitation invalide, expiré ou déjà utilisé. », déconnexion locale ;
  - erreur de `join_org` (adresse non autorisée, trop d'essais, compte d'un autre CSE…) → son message (liste fermée des messages connus de T5a ; tout autre cas : « Impossible de rejoindre ce CSE pour le moment. »), déconnexion locale ;
  - le message est affiché sur `/connexion?erreur=adhesion-…` (clé fixe, jamais le texte dans l'URL).
- **Nom affiché invalide** (61 caractères, retour à la ligne) : **je propose de rester sur `/bienvenue`** avec le message, sans déconnecter. C'est une faute de frappe, pas un refus. Le champ est aussi limité à 60 caractères dans le formulaire.
- Le compte sans CSE du seed (`sans-cse@hub.test`) arrive désormais sur `/bienvenue`, puis il est refusé (« Votre adresse ne permet pas de rejoindre ce CSE… ») et déconnecté. Le test T4 « compte sans CSE » est adapté.

### 5. Accueil

Rôle `admin` → lien « Administration » vers `/administration`, qui répond 404 jusqu'à 5c.

### 6. Seed local

- `demo-a` : `email_domains = ['demo-a.test']` (déjà le cas depuis T3, inchangé).
- `demo-b` : invitation nominative `invite@exterieur.test`, et deux codes valides 30 jours. `DEMB-2345` sert aux tests Playwright, `DEMB-6789` à ta vérification manuelle (un code ne sert qu'une fois).
- Les tests consomment ces invitations : pour les relancer en local, `npm run db:reset` d'abord (la CI repart toujours d'une base neuve). Les adresses des tests « par domaine » sont uniques à chaque exécution.

### 7. Tests

- **Unitaires** : empreinte (HMAC connu, 64 caractères hexadécimaux, IP prise dans le bon en-tête, IP absente) ; validation et normalisation du code ; `decideEnvoi` (limite atteinte, peut rejoindre ou non) ; nom affiché par défaut (mêmes exemples que pgTAP) ; traduction des messages de `join_org` ; options du cookie d'invitation.
- **Playwright** (Mailpit), chaque test avec sa propre IP simulée :
  - domaine : nouvelle adresse `@demo-a.test` → e-mail → `/bienvenue` → membre ;
  - code : `/rejoindre?code=DEMB-2345` → connexion → `/bienvenue` → membre de demo-b ; le cookie a disparu ;
  - invitation nominative (`invite@exterieur.test` sur demo-b) ;
  - adresse non autorisée → même message, aucun e-mail dans Mailpit, aucun compte créé ;
  - 21e essai depuis la même IP → aucun e-mail (le 20e en reçoit un) ; une autre IP en reçoit toujours ;
  - nom affiché personnalisé enregistré ; nom invalide refusé sur place ;
  - `/rejoindre` avec un code mal formé → message, pas de cookie ; cookie `httpOnly`, host-only, 30 min ;
  - code valide en format mais faux → adhésion refusée (`07-adhesion-refusee`), déconnecté ;
  - lien « Administration » visible pour l'admin, absent pour le membre ;
  - captures `06-bienvenue` et `07-adhesion-refusee` ajoutées.
- **pgTAP** : mis à jour pour la migration (voir blocage 1).

## Fin de tâche

`npm run lint`, `npm run build` ; CI verte ; `db:push:dev` (la migration de déplacement) ; advisors ; procédure de vérification. Réglages manuels pour toi sur hub-dev : modèle « Confirm signup », puis en T6 `SUPABASE_SECRET_KEY` et `JOIN_ATTEMPT_SECRET` sur Vercel.

## Impact

- **Isolation entre CSE** : inchangée côté base. Le cookie d'invitation est propre au sous-domaine : un code reçu pour demo-b n'est jamais envoyé à demo-a. Même s'il l'était, `join_org` refuse un code d'un autre CSE (T5a).
- **Migration de Kollex** : les comptes Kollex existent déjà et sont membres : ce parcours ne les concerne pas. Les liens d'invitation de Kollex devront pointer vers `/rejoindre?code=…`.

## Questions pour Lucas

1. **Création des comptes** : B (serveur, inscriptions fermées), recommandé, ou A (inscriptions rouvertes) ?
2. **Migration de déplacement** de `can_join` et `record_join_attempt` vers `platform` : d'accord ?
3. **Nom affiché invalide** : rester sur `/bienvenue` sans déconnecter (recommandé) ?
4. **`JOIN_ATTEMPT_SECRET` absent** : refus d'envoi par défaut (recommandé) ?
