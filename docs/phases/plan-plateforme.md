# Plateforme — espace super-admin au-dessus de tous les clients (admin.<domaine>)

## Demande (Lucas, 08/12/2026)
« Le superadmin ne doit pas être sur un CSE en particulier mais au-dessus de tous, c'est lui qui permet de créer les clients. »

## Décisions
- **Adresse dédiée** : `admin.<domaine>` (ex. `admin.hub.bressia.fr`, en local `admin.localhost:3100`). « admin » est déjà un sous-domaine réservé : aucun client ne peut le prendre. Le joker Vercel et la liste d'adresses de retour de Supabase (`*.hub.bressia.fr`) le couvrent déjà : aucun réglage à changer.
- **Rattaché à aucun CSE** : pas de CSE résolu, pas d'adhésion exigée. Session propre à `admin.<domaine>` (cookie limité à ce sous-domaine, comme pour un CSE) : être connecté sur un CSE ne connecte pas à la plateforme, et inversement.
- **Connexion propre** : même parcours que sur un CSE (lien + code à 6 chiffres, sans PKCE, ouvrir le lien ne consomme rien), même réponse dans le même délai quelle que soit l'adresse, essais limités par IP. L'e-mail ne part **que pour un super-admin** ; aucun compte n'est jamais créé ici. Un compte qui n'est pas super-admin (code reçu ailleurs) est déconnecté et reçoit le même refus qu'un code faux.
- `/superadmin` sur les sous-domaines des CSE est retiré (introuvable). L'accueil d'un CSE garde, pour un super-admin, un lien « Clients » vers `admin.<domaine>`.

## Ce qui est fait
- **Migration 23** (`20261223000023_plateforme_connexion.sql`) : `platform.can_access_platform(email)`, réservée au serveur (`service_role`), vraie seulement pour un super-admin. Ajoutée aux listes fermées de `10_isolation` et `20_org_public` ; contrôles dans `supabase/tests/29_plateforme.test.sql`.
- **Proxy** (`src/proxy.ts`) : `admin.<domaine>` est réécrit vers `src/app/plateforme` (`/` → `/plateforme`, `/nouveau` → `/plateforme/nouveau`, `/connexion`…), avec l'en-tête interne `x-hub-plateforme` (toujours supprimé puis recalculé). Les chemins `/plateforme…` sont introuvables (404) sur tout hôte.
- **Écrans** (`src/app/plateforme`) : Clients et Nouveau client (déplacés depuis `/superadmin`, inchangés), connexion, lien de l'e-mail, bouton « Se déconnecter ».
- **Gardes** : pages réservées → `exigerSuperAdmin` (hors `admin.<domaine>` : introuvable ; sinon page de connexion) ; connexion → `exigerPlateforme` ; chaque action vérifie en première ligne (contrôlé par `tests/unit/clients.test.ts`). La base revérifie tout.
- Clé secrète : un quatrième usage dans `src/lib/supabase/admin.ts` (`canAccessPlatform`), importé seulement par les deux actions de connexion (`tests/unit/adhesion.test.ts`).
- Tests : unitaires (`tenant.test.ts`, `clients.test.ts`, `adhesion.test.ts`), e2e `tests/e2e/17-superadmin.spec.ts` (connexion à la plateforme, création d'une société, aucun e-mail pour un membre, un admin de CSE ou une adresse inconnue, 404 de `/superadmin` et `/plateforme`, déconnexion).

## Isolation et Kollex
- Aucune lecture nouvelle : la liste des clients passe toujours par `list_clients` (super-admin seulement).
- Aucun changement de `organizations` ni de `memberships` : rien à signaler pour la migration de Kollex.

## Vérification manuelle (hub-dev, après fusion et migration 23)
1. Ouvrir `https://admin.hub.bressia.fr` : page « Connexion » de l'espace super-admin.
2. Saisir l'adresse du compte super-admin : e-mail reçu (lien et code). Se connecter : la liste des clients s'affiche (tous les clients).
3. « Nouveau client » : créer un client comme avant ; il apparaît dans la liste.
4. « Se déconnecter » : retour à la page de connexion de la plateforme ; la session sur `demo-a` reste ouverte.
5. Avec l'adresse d'un compte qui n'est pas super-admin : même message, mais aucun e-mail.
6. `https://demo-a.hub.bressia.fr/superadmin` : page « introuvable ». Sur l'accueil de `demo-a`, connecté en super-admin, le lien « Clients » mène à `admin.hub.bressia.fr`.
