# Clients — supprimer un client depuis l'espace super-admin

## Demande (Lucas, 09/12/2026)
« Il faut pouvoir supprimer un client. »

## Décisions
- **Comptes des salariés** (Lucas, 09/12/2026) : supprimés avec le client. Un compte ne sert qu'à un seul client (v1) ; aucune adresse ne reste dans le HUB. Jamais supprimés : les comptes super-admin (même membres du client) et le compte qui supprime.
- **Confirmation** : la suppression est irréversible ; il faut saisir à nouveau l'adresse du client (son sous-domaine), contrôlé par la base.

## Ce qui est fait
- **Migration 25** (`20261225000025_suppression_client.sql`) : `platform.delete_client(sous-domaine, confirmation)`, appelable par `authenticated`, réservée aux super-admins (`require_platform_admin`). Elle supprime le client ; toutes les tables rattachées (membres, entités, modules, invitations et codes, événements et inscriptions, message, journal du client, retraits, PRONOS, JARGO) suivent par leurs clés étrangères `on delete cascade`. Puis elle supprime les comptes des anciens membres. Journal de la plateforme (`org_id` vide, il survit) : `delete_org`, avec sous-domaine, type, nombres de membres et de comptes, jamais d'adresse.
- **Nouvelle exception advisor 0029** (`authenticated`) : `delete_client`, ajoutée aux listes fermées de `10_isolation` et `20_org_public`.
- **Images des événements** : la base ne supprime pas de fichier Storage. L'action retire ensuite le dossier du client du bucket `event-images`, grâce à deux politiques Storage réservées aux super-admins (lecture et suppression, ce bucket seulement). Un échec à cette étape laisse des fichiers privés orphelins, sans effet sur la suppression.
- **Écran** (Clients, sur `admin.<domaine>`) : « Supprimer le client » sur chaque carte, avec un rappel de ce qui sera effacé, le champ de confirmation et le bouton « Supprimer définitivement ». Message après suppression : nombre de comptes supprimés.
- Tests : `supabase/tests/32_suppression_client.test.sql` (refus pour admin, membre, compte sans CSE ; client inconnu ; confirmation fausse ; suppression complète ; comptes super-admin gardés ; autre client intact ; journal sans adresse), e2e `tests/e2e/17-superadmin.spec.ts` (confirmation refusée, puis suppression de la société créée).

## Isolation et Kollex
- Un seul client touché, nommé et confirmé ; seul un super-admin agit. Aucune lecture nouvelle.
- Aucune table de Kollex concernée.

## Remarque
L'adresse du client supprimé affiche « CSE introuvable » au plus tard une minute après (mise en cache de l'existence des CSE par le proxy).

## Vérification manuelle (hub-dev, après fusion et migration 25)
1. Sur `https://admin.hub.bressia.fr`, créer un client de test (« Nouveau client »).
2. Sur sa carte : « Supprimer le client ». Saisir une autre adresse puis « Supprimer définitivement » : refus « Confirmation incorrecte ».
3. Saisir l'adresse exacte du client : message « Client … supprimé », la carte disparaît.
4. Une minute plus tard, ouvrir l'adresse du client : « CSE introuvable ».
