# Super-admin séparé des clients

## Demande (Lucas, 21/12/2026)
La console super-admin est à lui seul, pour créer et gérer ses clients, sans lien ni authentification commune avec les espaces des clients. Décision : « Séparer totalement ».

## Constat avant
Seul Lucas était super-admin et aucun client n'atteignait la console, mais son compte était aussi admin de demo-a : lien « Clients » sur l'accueil du CSE, saisie des scores PRONOS dans l'espace client.

## Ce qui est fait
- **Migration 42** (`20261231000042_superadmin_separe.sql`) : deux triggers interdisent à un compte d'être à la fois super-admin et membre d'un client ; `can_join` répond non pour un super-admin (aucun e-mail de connexion sur un CSE) ; `create_client` et `invite_client_admin` refusent son adresse avec un message lisible.
- **Scores PRONOS** : `/pronos/editeur` devient `admin.<domaine>/pronos`, sans condition de CSE ni de module. Les fonctions de la base (migration 15) ne changent pas.
- **Liens retirés** côté client : « Clients » (accueil et rubriques) et « Saisir les scores (Éditeur) ».
- **`demo:dev`** ne crée plus de super-admin et refuse l'adresse d'un super-admin.
- Jeu local et CI : `super@hub.test` (super-admin sans CSE), `admin2@demo-a.test` (second admin de demo-a).

## Limite
Les comptes de tous les espaces sont dans le même projet Supabase. La séparation tient aux rôles, aux adresses et aux sessions, pas à deux bases distinctes.

## Isolation et Kollex
- Aucune lecture nouvelle, aucun droit nouveau. Les listes fermées de fonctions exécutables ne changent pas.
- Divergence : un compte Kollex à la fois super-admin et membre devra être dédoublé à la migration.

## Après fusion, sur hub-dev
1. Appliquer la migration 42 (`npm run db:push:dev`).
2. Retirer l'adhésion du compte super-admin à demo-a. Les triggers ne touchent pas les lignes existantes.

## Vérification manuelle
1. Sur `https://admin.hub.bressia.fr`, se connecter : le menu montre « Clients », « Nouveau client » et « Scores PRONOS ».
2. « Scores PRONOS » : les compétitions s'affichent, un résultat s'enregistre.
3. Sur `https://demo-a.hub.bressia.fr/connexion`, saisir l'adresse super-admin : aucun e-mail n'arrive.
4. Se connecter à demo-a avec un compte admin : aucun lien « Clients » ni « Saisir les scores ».
