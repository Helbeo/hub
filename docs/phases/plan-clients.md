# Clients — espace super-admin : créer un CSE ou une société et lui ouvrir le HUB

## Demande (Lucas, 08/12/2026)
« Je veux créer mon interface d'administration dans laquelle je vais pouvoir créer des nouveaux clients. Les nouveaux clients, ce sera soit des sociétés, soit des CSE. Quand je les crée, il faut que ça leur ouvre l'accès au hub. »

## Décisions
- **Type de client** (Lucas, 08/12/2026) : le type est enregistré, et les écrans des salariés disent « entreprise » au lieu de « CSE » pour une société. Les deux types ont les mêmes fonctions et les mêmes modules.
- **Où** : d'abord `/superadmin` sur le sous-domaine du super-admin ; **remplacé** (demande de Lucas, 08/12/2026) par un espace au-dessus de tous les clients, `admin.<domaine>`, avec sa propre connexion : voir [`plan-plateforme.md`](plan-plateforme.md). Le domaine racine reste toujours en 404.
- **Comment l'accès est ouvert** (choix par défaut, annoncé à Lucas) : les quatre étapes de [`docs/ouvrir-un-cse.md`](../ouvrir-un-cse.md), en une seule opération : client, domaines, modules, puis invitation admin nominative de 30 jours pour le premier admin. L'écran donne le lien de connexion et un message prêt à envoyer. **Aucun e-mail automatique** : le code part quand la personne saisit son adresse sur `/connexion`. Tant que le SMTP intégré de Supabase est utilisé, il n'envoie qu'aux membres de l'équipe du projet Supabase (SMTP dédié : décision ouverte).

## Ce qui est fait
- **Migration 22** (`20261222000022_clients_superadmin.sql`) :
  - `platform.organizations.kind` : `cse` (par défaut) ou `societe` ;
  - `platform.get_org_public` renvoie aussi `kind` (recréée, mêmes droits) : textes de la page de connexion avant connexion ;
  - `platform.list_clients()` : tous les clients, modules actifs, nombre de membres et d'admins, invitation admin en cours ;
  - `platform.create_client(type, nom, sous-domaine, couleur, domaines, modules, adresse du premier admin)` : tout ou rien. Contrôles : sous-domaine (3 à 40 caractères, ni tiret au début, à la fin ou en double, liste de sous-domaines réservés : www, api, admin, superadmin…), couleur `#rrggbb`, domaines valides et jamais grand public (gmail.com, orange.fr…), modules du catalogue, adresse valide et pas déjà membre d'un autre client. Journal : `create_org`, `enable_module`, `invite_admin`, acteur = le super-admin, jamais d'adresse ;
  - `platform.invite_client_admin(sous-domaine, adresse)` : nouvelle invitation admin quand la première a expiré ou visait la mauvaise personne. L'invitation en cours est révoquée (journalisé `revoke_invitation`) ;
  - règles internes dans `platform_private` (aucun rôle de l'API) : `subdomain_reserved`, `email_domain_public`, `require_platform_admin`, `check_client_admin_email`.
- **Changement de règle** : jusqu'ici, ouvrir un client et inviter son premier admin était réservé au serveur (`invite_admin`, `set_org_module`). Les trois nouvelles fonctions sont appelables par `authenticated` et vérifient elles-mêmes le super-admin (`is_platform_admin`), comme l'Éditeur des scores. `invite_admin` et `set_org_module` restent réservées au serveur : seule `create_client` les appelle, côté base.
- **Nouvelles exceptions advisor 0029** (`authenticated`) : `list_clients`, `create_client`, `invite_client_admin`, ajoutées aux listes fermées de `10_isolation` et `20_org_public`.
- **Écrans** :
  - `/superadmin` : une carte par client (type, nom, adresse, modules, membres et admins, domaines, date), lien de connexion à copier, invitation admin en cours, « Inviter le premier admin » ou « Inviter un autre admin » ;
  - `/superadmin/nouveau` : type (CSE ou société), nom, sous-domaine proposé d'après le nom, couleur, domaines e-mail, modules, adresse du premier admin. Après la création : récapitulatif, lien de connexion et message à copier ;
  - accueil : lien « Clients » pour les super-admins ;
  - garde : `exigerSuperAdmin` sur le layout, chaque page et chaque action (contrôlé par `tests/unit/clients.test.ts`), et la base revérifie.
- **Textes « entreprise »** pour une société : accueil (visiteur, aucune application, bandeau « Message de l'entreprise », pied de page), connexion (messages d'erreur), bienvenue, « Ce compte n'a pas accès à cette entreprise. », messages d'adhésion, PRONOS (aucun concours).
- `estSuperAdmin` déplacé de `src/lib/pronos-editeur.ts` vers `src/lib/super-admin.ts` (même lecture, utilisée par l'Éditeur et par l'espace super-admin).
- Tests : `supabase/tests/28_clients.test.sql`, listes fermées mises à jour (`01_schema`, `10_isolation`, `20_org_public`), `tests/unit/clients.test.ts`, e2e `tests/e2e/17-superadmin.spec.ts` (création d'une société, page de connexion aux mots de l'entreprise, entrée du premier admin, refus pour un membre et un admin de CSE).

## Kollex
`organizations` de Kollex n'a pas de colonne équivalente à `kind`. **Divergence signalée** : à la migration de Kollex, ses CSE reçoivent `kind = 'cse'` (la valeur par défaut) ; aucun autre changement.

## Isolation entre clients
- La liste des clients couvre tous les clients par nature : elle passe par `list_clients`, refusée à tout compte qui n'est pas super-admin (pas de lecture `.from` sans filtre `org_id`).
- Lectures sans filtre `org_id`, exceptions nommées dans `tests/unit/lectures-cse.test.ts` : statut de super-admin (par `user_id`) et catalogue des modules (commun).
- Un compte = un client (v1) : `create_client` refuse une adresse déjà membre d'un autre client, car `join_org` la refuserait le jour de la connexion.

## Pas encore fait (à décider)
- Supprimer un client : fait, voir [`plan-suppression-client.md`](plan-suppression-client.md).
- Modifier un client après sa création (nom, couleur, domaines, type), activer ou suspendre un module depuis l'écran (aujourd'hui : `npm run module:dev`).
- Textes de JARGO (« Aujourd'hui dans le CSE », badges « Premier du CSE »…) et des écrans d'administration du client : encore « CSE » pour une société.
- Envoi automatique d'un e-mail d'invitation au premier admin (exige un SMTP dédié).

## Vérification manuelle (hub-dev, après fusion et migration 22 : `npm run db:push:dev`)
1. Se connecter sur `demo-a.hub.bressia.fr` avec le compte super-admin : le lien « Clients » apparaît en haut de l'accueil.
2. « Clients » : demo-a et demo-b sont listés, avec leurs modules et leurs membres.
3. « Nouveau client » : choisir « Société », nom « Société Test », vérifier le sous-domaine proposé (`societe-test`), cocher PRONOS, saisir une adresse de l'équipe Supabase pour le premier admin, puis « Créer la société ».
4. Le récapitulatif affiche `https://societe-test.hub.bressia.fr/connexion` et un message à copier.
5. Dans une fenêtre privée, ouvrir `https://societe-test.hub.bressia.fr` : « …les applications de votre entreprise ».
6. Se connecter avec l'adresse du premier admin : code reçu, page Bienvenue (« rejoignez votre entreprise »), puis accueil avec « Administration » et la tuile PRONOS.
7. Revenir sur « Clients » : la société affiche « 1 dont 1 admin » et « Le client a son admin ».
8. L'espace a depuis déménagé sur `admin.hub.bressia.fr` : voir [`plan-plateforme.md`](plan-plateforme.md).

## Complément du 22/12/2026
À la création, toutes les briques du catalogue sont cochées (demande de Lucas) ; le super-admin décoche celles qu'il ne veut pas ouvrir. Le message « À faire à part pour Kollex » est retiré : depuis K6, Kollex est dans le HUB et n'exige plus rien sur kollex.fr.

## Vue « Clients » modernisée (demande de Lucas du 22/12/2026)
- La page `admin.<domaine>` affiche une liste compacte ; le clic sur un client ouvre ses détails, un seul à la fois.
- **Migration 45** (`20261231000045_clients_emails_admins.sql`) : `list_clients` renvoie aussi `admin_emails`, l'adresse des admins de chaque client. Mêmes droits, toujours réservée aux super-admins. Tant qu'elle n'est pas appliquée, la page marche et affiche « Adresse indisponible pour le moment. »
- Modules : interrupteurs avec le pictogramme de chaque module, ici et dans « Nouveau client » (`src/components/superadmin/choix-modules.tsx`). « Enregistrer les modules » apparaît dès qu'il y a un changement ; rien ne part avant.
- En-tête de toutes les administrations : logo et texte centrés sur la même ligne.

Procédure de test (hub-dev, après fusion et migration 45) :
1. Ouvrir `admin.<domaine>` : une ligne par client, logo et « Administration » alignés.
2. Cliquer sur un client : ses détails s'ouvrent, avec l'adresse de son admin. Cliquer sur un autre : le premier se referme.
3. Changer un interrupteur : « Enregistrer les modules » apparaît. « Annuler » remet l'état d'avant.
4. Changer de nouveau et enregistrer : « Modules enregistrés. », et la tuile apparaît ou disparaît chez le client.
