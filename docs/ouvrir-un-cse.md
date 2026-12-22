# Ouvrir un nouveau CSE client

Procédure d'ouverture d'un CSE (T6b). Depuis les migrations 22 et 23, le plus simple est l'espace de la plateforme `admin.<domaine>` (« Nouveau client » : création, domaines, modules, premier admin ; voir [`docs/phases/plan-clients.md`](phases/plan-clients.md)). Ce document décrit les étapes faites par cet écran, et la voie de secours par script lancé contre la base, avec le garde-fou de cible : aujourd'hui **hub-dev seulement**, et seulement pour les deux CSE de démo (`npm run demo:dev`). Les étapes, elles, sont celles de tout futur CSE ; chacune est faite par une fonction de la base réservée au serveur et journalisée.

## Les quatre étapes

### 1. Créer le CSE

Il faut :
- un **sous-domaine** : lettres minuscules, chiffres et tirets, par exemple `acme`. Le CSE sera servi sur `https://acme.hub.bressia.fr` (plus tard : sur le domaine définitif) ;
- un **nom affiché**, par exemple « CSE Acme » : il apparaît sur la page de connexion, l'accueil et l'affiche QR ;
- une **couleur** (`branding.couleur`, par exemple `#2563eb`) : couleur de la page de connexion et de l'accueil.

Une ligne dans `platform.organizations`. Le sous-domaine est unique. Le changer plus tard casse les liens déjà envoyés et les affiches imprimées : bien le choisir dès le départ.

### 2. Domaines e-mail autorisés (facultatif)

`email_domains` : liste des domaines dont toute adresse peut rejoindre le CSE sans invitation (par exemple `acme.fr`).
- À ne mettre que si **tous** les porteurs d'une adresse de ce domaine sont des salariés couverts par le CSE (pas de domaine partagé avec une autre société, ni de domaine grand public comme `gmail.com`).
- Sans domaine, on n'entre que par invitation : nominative, ou code collectif (affiche QR), créés ensuite par l'admin du CSE dans `/admin/invitations`.
- Les CSE de démo n'en ont pas.

### 3. Modules

Activer les modules achetés : `platform.set_org_module(<sous-domaine>, <module>, true)`, réservée au serveur et journalisée (`enable_module`).

Sur hub-dev : `npm run module:dev -- <sous-domaine> pronos on`.

Pour un client existant, le plus simple est de cliquer sur lui dans la liste des clients de `admin.<domaine>`, puis d'utiliser les interrupteurs des modules (migration 43). L'admin du CSE affiche ou masque ensuite les modules ouverts dans `/admin/briques`.

Suspendre : `off` (journalisé `suspend_module`). La ligne et les réglages du module sont gardés, et `on` le réactive.

### 4. Inviter le premier admin

`platform.invite_admin(<sous-domaine>, <adresse>)` :
- réservée au serveur (`service_role`) : ni un admin de CSE ni un super-admin connecté ne peuvent l'appeler depuis l'application ;
- crée une invitation **nominative**, à **usage unique**, valable **30 jours** (un an au plus), avec le rôle **admin** ;
- est journalisée (`invite_admin`, sans l'adresse dans le journal).

La personne se connecte ensuite sur `https://<sous-domaine>.hub.bressia.fr/connexion` avec cette adresse :
1. elle reçoit le code par e-mail ;
2. elle donne son nom sur `/bienvenue` ;
3. elle devient **admin** du CSE (`join_org` applique le rôle de l'invitation ; journalisé `join_as_admin`).

Ensuite, c'est elle qui invite les salariés : `/admin/invitations`, invitations **membre** uniquement. Un admin de CSE ne peut jamais créer d'invitation admin : `create_invitation` n'a pas de paramètre de rôle, et c'est vérifié par `supabase/tests/45_invitation_role.test.sql`.

**Prérequis tant que le SMTP intégré de Supabase est utilisé** : il n'envoie qu'aux membres de l'équipe du projet Supabase. Un vrai CSE client exige d'abord un SMTP dédié (décision ouverte).

## Aujourd'hui : les CSE de démo de hub-dev

```bash
npm run demo:dev -- --admin-email <adresse>
```

Le script (`scripts/demo-dev.mjs`, SQL dans `supabase/tests/fixtures/demo-dev.psql`) fait les quatre étapes pour `demo-a` et `demo-b` :
- `demo-a` « CSE Démo A » (bleu) et `demo-b` « CSE Démo B » (vert), sans domaine e-mail ;
- PRONOS sur demo-a ;
- invitation du premier admin de demo-a pour l'adresse donnée ;
- 5 membres fictifs sur demo-b, qui ne peuvent pas se connecter.

Il ne donne jamais le rôle de super-admin, et refuse l'adresse d'un super-admin : un super-admin n'est membre d'aucun client (migration 42, [`plan-superadmin-separe.md`](phases/plan-superadmin-separe.md)).

Il est relançable sans doublon, et le même SQL est testé par pgTAP (`supabase/tests/50_demo_dev.test.sql`).

L'adresse n'est passée qu'en argument : elle n'est écrite dans aucun fichier ni aucun commit (contrôlé par `tests/unit/demo-dev.test.ts`).

## Depuis l'espace super-admin (migration 22)

Un super-admin connecté sur l'espace de la plateforme, `admin.<domaine>` (ex. `admin.hub.bressia.fr`, rattaché à aucun client, voir [`plan-plateforme.md`](phases/plan-plateforme.md)), fait les quatre étapes en une fois sur « Nouveau client », pour un client de type **CSE** ou **société** (les écrans des salariés d'une société disent « entreprise »). La base (`platform.create_client`) vérifie qu'il est super-admin, contrôle tout (sous-domaine réservé ou pris, domaine grand public, adresse déjà membre d'un autre client), journalise, et crée l'invitation du premier admin. L'écran donne le lien de connexion et un message à lui envoyer ; aucun e-mail ne part avant qu'il saisisse son adresse. Détails : [`docs/phases/plan-clients.md`](phases/plan-clients.md).
