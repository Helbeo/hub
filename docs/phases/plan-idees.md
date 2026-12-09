# Boîte à idées — module `idees`

## Demande (Lucas, 09/12/2026)
« Une brique Boîte à idées avec un système de votes positifs. » Les salariés proposent des idées, leurs collègues les soutiennent (pas de vote contre). Décision de Lucas (09/12) : le nom de l'auteur est visible de tous les salariés du CSE.

## Ce qui est fait
- **Migration 27** (`20261227000027_idees.sql`) ; numéros convenus avec les briques menées en parallèle : 26 = Mes avantages, 27 = Boîte à idées, 28 = Sondages et votes.
  - Catalogue : module `idees` (« Boîte à idées »), activable par CSE comme PRONOS et JARGO (`npm run module:dev -- <cse> idees on`).
  - Schéma `idees` (exposé par l'API) : `ideas` (`org_id`, auteur membre du même CSE en FK composite, titre 3 à 120, description facultative ≤ 1000, statut, réponse des élus ≤ 500) et `votes` (un soutien par membre et par idée, FK composites `(idea_id, org_id)` et `(org_id, user_id)`).
  - **Aucun droit direct sur les tables** (RLS activée, aucune politique) : tout passe par 5 fonctions security definer (`search_path` vide) qui vérifient membre + CSE + module actif : `list_ideas`, `submit_idea`, `set_vote`, `set_status` (admin), `delete_idea`. Qui a soutenu quoi ne sort jamais : seuls le total et « mon soutien ».
  - Schéma `idees_private` (jamais exposé, aucun droit) : `idea_json`, `my_org`.
  - Alerte advisor 0029 (`authenticated` peut exécuter une fonction security definer) attendue sur les 5 fonctions de `idees`, comme pour `jargo` et `pronos` ; liste fermée contrôlée par `82_idees.test.sql`.
  - Journal (`platform.audit_log`) : `idees_set_status` et `idees_delete` (retrait par un admin).
  - Tables propres au HUB : aucun impact sur la future migration de Kollex.
- **Écran `/idees`** (tuile « Boîte à idées », ampoule corail : tokens `--mod-idees-*`) : formulaire « Proposer une idée », liste triable (« Les plus soutenues » / « Les plus récentes »), bouton « Je soutiens » (pressé = soutien donné, retirable), pastille de statut, « Réponse du CSE ». Admin : « Répondre ou changer le statut », « Retirer l'idée » (confirmation en deux temps).
- Tests : `supabase/tests/82_idees.test.sql`, `40_modules_purges` (catalogue), `tests/unit/idees.test.ts`, `modules.test.ts`, `design-tokens.test.ts`, e2e `tests/e2e/18-idees.spec.ts` (module activé sur demo-a dans `seed.sql`).

## Choix faits sans décision explicite (à confirmer par Lucas)
- Pas de soutien à sa propre idée (le total s'affiche, sans bouton).
- Statuts : Nouvelle, À l'étude, Retenue, Réalisée, Non retenue. Plus de nouveau soutien sur une idée réalisée ou non retenue (les soutiens déjà donnés restent comptés).
- L'auteur peut retirer son idée tant qu'elle est « Nouvelle » ; un admin peut retirer n'importe quelle idée (modération).
- Pas de modification d'une idée après publication.
- Au plus 5 idées par salarié sur 24 h (anti-envoi en rafale).
- Départ d'un salarié : ses idées restent (« Ancien membre »), ses soutiens disparaissent.
- Pas de notification (ni à l'auteur quand les élus répondent, ni aux admins à chaque idée).

## Mise en place sur hub-dev (Lucas)
1. **Data API** : Project Settings → Data API → Exposed schemas : ajouter `idees` (ne pas ajouter `idees_private`).
2. SQL Editor : coller et exécuter `migrations-hub-dev/4-migration-27-idees.sql` (fichier du projet).
3. Activer le module pour demo-a : `select platform.set_org_module('demo-a', 'idees', true);` dans le SQL Editor.

## Vérification manuelle (hub-dev)
1. Se connecter sur `demo-a.<domaine>` : la tuile « Boîte à idées » (ampoule corail) apparaît dans « Vos applications ».
2. L'ouvrir, écrire une idée (et des détails), « Proposer mon idée » : « Merci ! » s'affiche, l'idée apparaît avec votre nom et « Votre idée » ; pas de bouton de soutien sur la sienne.
3. Dans un autre navigateur, se connecter avec un autre compte de demo-a : l'idée est visible avec le nom de l'auteur ; cliquer le pouce : il devient plein, compteur à 1 ; recliquer : retour à 0.
4. Avec un compte admin : « Répondre ou changer le statut », choisir « À l'étude », écrire une réponse, « Enregistrer » : pastille et « Réponse du CSE » à jour ; l'auteur les voit en rechargeant.
5. L'auteur ne peut plus retirer l'idée (« À l'étude ») ; l'admin la retire : « Retirer l'idée » → « Oui, retirer ».
6. Sur `demo-b.<domaine>` (module non activé) : pas de tuile, `/idees` affiche « Page introuvable ».
