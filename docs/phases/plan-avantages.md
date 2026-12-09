# Brique « Mes avantages » — avantages, réductions et bons plans du CSE

## Demande (Lucas, 09/12/2026)
Une brique « Mes avantages » où l'admin publie les avantages du CSE, les réductions et autres bons plans ; sur l'accueil, cette rubrique est dans une section séparée des jeux.

## Ce qui est fait
- **Migration 26** (`20261226000026_avantages.sql`), numéro convenu avec les threads Boîte à idées (27) et Sondages (28) :
  - module du catalogue `avantages` (« Avantages ») : activé CSE par CSE comme PRONOS et Jargo (case dans « Nouveau client », ou `npm run module:dev -- <cse> avantages on`). Brique non activée ou suspendue : rien n'est lisible ni modifiable, même par l'admin ;
  - schéma `avantages` (exposé par l'API, comme `pronos` et `jargo`), table `avantages.offers` : titre (1 à 120), catégorie (`reduction`, `billetterie`, `loisirs`, `bon_plan`), description (2000), code promo (60), lien (https seulement, 500), dernier jour de validité, auteur membre du même CSE (FK composite) ;
  - lecture (GRANT select + RLS) : membres du CSE dont la brique est active ; super-admin tout ; anon et service_role : rien ;
  - écritures uniquement par des fonctions security definer (`search_path` vide) : `save_offer` (créer / modifier ; date de fin passée refusée à la création ; journal `create_offer` / `update_offer`) et `delete_offer` (journal `delete_offer`), admin de son CSE et brique active ;
  - **Nouvelles exceptions advisor 0029** (`authenticated`) : `avantages.save_offer`, `avantages.delete_offer`, liste fermée contrôlée par `80_avantages.test.sql` ;
  - pas de schéma privé : l'aide RLS réutilise `platform_private.current_org_id()` et `module_enabled()` ;
  - table propre au HUB : aucun impact sur la future migration de Kollex.
- **Accueil** : section « Mes avantages » sous « Vos applications » (les jeux), avant les événements, seulement si la brique est active. Jamais une tuile parmi les applications (`MODULES_RUBRIQUES` dans `src/lib/modules-regles.ts`). Les 3 derniers avantages valables et « Voir tous les avantages » ; sans avantage, une phrase (et « Publier un avantage » pour un admin).
- **Page `/avantages`** : tous les avantages valables, rangés par catégorie (pastilles de navigation). Carte : catégorie, titre, description, code promo copiable en un clic, date de fin, « Voir l'offre » (nouvel onglet, `noopener noreferrer`).
- **Administration** : lien « Avantages » (si la brique est active) ; `/admin/avantages` (publiés puis expirés), `/admin/avantages/nouveau`, `/admin/avantages/[id]` (modification, suppression avec confirmation).
- **Identité** (DA claire, principe 2) : turquoise « lagon » `--mod-avantages*` (icône cadeau en dégradé, pastilles de catégorie), distincte de l'or de Kollex, du bleu de PRONOS, du violet de Jargo, du rose de la Boîte à idées, de l'orange des Sondages et de la menthe du HUB. Contrastes testés.
- Tests : `supabase/tests/80_avantages.test.sql`, catalogue (`40_modules_purges`), `tests/unit/avantages.test.ts`, `modules.test.ts`, `design-tokens.test.ts`, e2e `tests/e2e/18-avantages.spec.ts`. Jeu d'essai local : brique active sur demo-a.

## Choix faits sans décision explicite (à confirmer)
- Brique activable CSE par CSE (comme les applications), et non toujours présente comme les événements.
- Quatre catégories : Réductions, Billetterie, Loisirs et voyages, Bons plans.
- Pas d'image ni de logo de partenaire en v1 (possible ensuite, sur le modèle des images d'événements).
- Un avantage expiré disparaît pour les salariés ; l'admin le voit encore (« Expirés ») et peut le prolonger.
- Tous les membres du CSE voient tous les avantages (pas d'option par entité).

## Mise en place sur hub-dev (après fusion)
1. SQL Editor de hub-dev : coller `migrations-hub-dev/4-migration-26-avantages.sql` (dossier du projet), « Run ».
2. **Project Settings → Data API → Exposed schemas** : ajouter `avantages` (sans retirer les autres), enregistrer.
3. Activer la brique pour demo-a : la ligne facultative en fin du fichier SQL, ou `npm run module:dev -- demo-a avantages on`.

## Vérification manuelle (hub-dev)
1. Se connecter sur `demo-a.<domaine>` avec un compte admin : sous « Vos applications », la section « Mes avantages » apparaît (« Aucun avantage publié… », lien « Publier un avantage »).
2. Administration → « Avantages » → « Nouvel avantage » : titre, catégorie « Billetterie », code promo, lien `https://…`, date de fin ; « Publier l'avantage ».
3. Accueil : la carte apparaît dans « Mes avantages », à part des tuiles des applications. « Copier » copie le code ; « Voir l'offre » ouvre le site dans un nouvel onglet.
4. « Voir tous les avantages » : page rangée par catégorie.
5. Modifier l'avantage (code promo) : la carte suit. Le supprimer : il disparaît.
6. Avec un membre (non admin) : la section et la page sont visibles, sans « Gérer les avantages » ; `/admin/avantages` est introuvable.
7. Sur un CSE sans la brique (demo-b) : ni section, ni page `/avantages`, ni lien « Avantages » dans l'administration.
