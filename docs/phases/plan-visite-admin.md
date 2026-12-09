# Visite guidée de l'administration — première connexion d'un admin

## Demande (Lucas, 09/12/2026)
Quand l'admin se connecte pour la première fois, lui faire un tutoriel en le guidant dans les menus d'administration.

## Ce qui est fait
- **Migration 24** (`20261224000024_visite_admin.sql`) :
  - colonne `platform.memberships.admin_tour_done_at` (timestamptz, null = visite à faire) ; lisible comme le reste de l'annuaire (GRANT select de la colonne + politique `memberships_select`), jamais écrite directement ;
  - `platform.finish_admin_tour()` (security definer, `search_path` vide) : admin de son CSE, ne touche que SA ligne (`user_id = auth.uid()`, `org_id` = son CSE) ; idempotente (la première date est gardée).
  - **Nouvelle exception advisor 0029** (`authenticated`) : `finish_admin_tour`, ajoutée aux listes fermées de `10_isolation` et `20_org_public`.
  - **Kollex** : colonne propre au HUB, nullable, sans équivalent dans `profiles`. La future migration n'a rien à mapper (les admins importés verront la visite une fois). Divergence signalée, sans effet sur le mapping.
- **Visite** (`src/components/admin/visite-admin.tsx`, étapes dans `src/lib/visite-admin-regles.ts`) :
  1. accueil : bouton « Administration » mis en lumière ;
  2. Invitations, 3. Membres, 4. Message, 5. Événements : la visite ouvre chaque page et met son menu en lumière ;
  6. Concours PRONOS (si le module est actif) ;
  7. fin : bouton « Visite guidée » pour la revoir.
  - Carte blanche du HUB, pastille menthe « Visite guidée · n / N », points d'avancement menthe, bouton principal à la couleur du CSE ; le reste de la page est assombri (contour menthe autour du menu présenté). Sur téléphone la carte est en bas de l'écran, sur ordinateur sous le menu présenté.
  - « Passer la visite », la croix ou Échap : la visite s'arrête et la base le retient (`terminerVisiteAdmin` → `finish_admin_tour`). « Terminer » de même.
  - « Visite guidée » (navigation de l'administration) la relance depuis l'accueil, à tout moment.
  - Pendant la visite, l'étape est gardée dans l'onglet (sessionStorage) pour suivre d'une page à l'autre.
  - Si la colonne n'existe pas encore (base pas migrée), la visite ne s'affiche pas et rien d'autre ne change.
- Lecture filtrée explicitement sur l'`org_id` du CSE résolu (`src/lib/visite-admin.ts`), contrôlée par `tests/unit/lectures-cse.test.ts`.
- Seed local : les admins du jeu d'essai ont déjà fait la visite (les tests e2e existants ne la voient pas).
- Tests : `supabase/tests/31_visite_admin.test.sql` (droits, refus membre / sans CSE / visiteur, écriture directe refusée, seule la ligne de l'admin change, date gardée, isolation), `tests/unit/visite-admin.test.ts` (étapes, mots « entreprise », cibles présentes dans la navigation, règle de démarrage), e2e dans `tests/e2e/17-superadmin.spec.ts` (le premier admin d'un nouveau client : toutes les étapes, Précédent, Passer retenu par la base, relance, Échap ; captures `18-visite-*`).

## Choix faits sans décision explicite (à confirmer)
- La visite s'affiche aussi une fois aux admins déjà existants (ils ne l'ont jamais vue).
- Visite des seuls admins (rien pour les salariés).
- Les menus sont présentés dans l'ordre de la navigation ; « Invitations » en premier car c'est la première chose à faire.

## Vérification manuelle (hub-dev, après fusion et migration 24)
1. Appliquer `migrations-hub-dev/3-migration-24-visite-admin.sql` dans le SQL Editor de hub-dev.
2. Se connecter sur un CSE avec un compte admin : une carte « Bienvenue dans votre espace admin » s'ouvre, le bouton « Administration » est entouré de menthe.
3. « Commencer » : la page Invitations s'ouvre, le menu « Invitations » est mis en lumière. « Suivant » jusqu'au bout : Membres, Message, Événements (et Concours PRONOS si actif), puis « C'est à vous ! ».
4. « Terminer », se déconnecter, se reconnecter : plus de visite.
5. Administration → « Visite guidée » : la visite recommence depuis l'accueil.
6. Se connecter avec un membre (non admin) : aucune visite, aucun bouton « Visite guidée ».
