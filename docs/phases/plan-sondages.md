# Sondages et votes — module SONDAGES

Statut : **réalisé sur la branche, en attente de relecture de Lucas (PR)**. Les règles de la section 2 sont des choix par défaut à confirmer (section 7). Rien n'est appliqué sur hub-dev avant fusion.

## 1. Demande (Lucas, 09/12/2026)

> Je veux intégrer également une brique Sondages et votes : choix de la sortie, du cadeau de Noël, d'un thème…

(La Boîte à idées, demandée dans le même message, est une autre tâche : migration 27.)

## 2. Règles (choix par défaut)

- L'admin du CSE crée un sondage : une **question**, une précision facultative, **2 à 10 choix**.
- **Une seule réponse**, ou **plusieurs** si l'admin coche « Plusieurs réponses possibles ».
- **Vote secret** : personne, admin compris, ne voit qui a voté quoi. On voit le nombre de voix par choix et le nombre de votants.
- **Résultats pour les salariés**, au choix de l'admin pour chaque sondage : **après avoir voté** (par défaut) ou **à la clôture seulement** (cadeau surprise…). L'admin voit toujours les résultats.
- Un salarié peut **changer ou retirer son vote** tant que le sondage est ouvert.
- **Fin** : date facultative (« dernier jour de vote », le vote ferme à minuit, heure de Paris), ou clôture à la main par l'admin, qui peut rouvrir (sauf si la date de fin est passée : il la change d'abord).
- Les **choix sont figés dès le premier vote** (la question, la précision, la date et le réglage des résultats restent modifiables).
- Départ d'un salarié : ses votes restent comptés (résultats inchangés), sans lien avec son compte.

## 3. Modèle de données (migration 28 : `20261228000028_sondages.sql`)

Module du catalogue (`platform.modules` : `sondages`, « Sondages »), activé par CSE comme PRONOS et Jargo, sur le modèle de J1.

- `sondages.polls` : `org_id`, `question` (1–200), `description` (1000 max), `multiple`, `results_visibility` (`apres_vote` / `a_la_cloture`), `closes_at` (minuit à Paris après le dernier jour), `closed_at` (clôture à la main), auteur membre du même CSE (FK composite, `set null` au départ).
- `sondages.options` : `poll_id`, `org_id`, `position` (1–10), `label` (1–120) ; FK composite `(poll_id, org_id)` vers le sondage du **même CSE**.
- `sondages.votes` : une ligne par choix coché ; `ballot_id` (bulletin : compte les votants, même anonymisés) ; FK composite `(option_id, poll_id, org_id)` (un choix de **ce** sondage, du même CSE) et `(user_id, org_id)` vers un membre du **même CSE** (`set null (user_id)` au départ).
- `sondages_private` (jamais exposé) : `in_my_org` (aide RLS), `is_open`, `require_member`, `require_admin` (internes).

## 4. Sécurité

- **Droits** : `anon` rien ; `authenticated` **lit** `polls` et `options` ; **aucun droit sur `votes`** (vote secret, même pour un admin ou un super-admin) ; aucune écriture directe ; `service_role` rien.
- **RLS** : CSE de l'appelant **et** module actif (non suspendu) ; super-admin : sondages et choix de tous les CSE (comme le socle), jamais les votes.
- **Fonctions pour `authenticated`** (security definer, `search_path` vide) — **exceptions voulues de l'advisor 0029** « security definer function executable », liste fermée contrôlée par `81_sondages.test.sql` :
  - `sondages.get_polls()` : sondages du CSE, ses propres votes, nombre de votants ; totaux par choix seulement s'ils sont visibles pour lui ;
  - `sondages.vote(uuid, uuid[])` : membre ; sondage ouvert de son CSE ; choix de ce sondage ; un seul sauf « plusieurs réponses » ; liste vide = retirer son vote ;
  - `sondages.save_poll(…)`, `sondages.set_poll_closed(uuid, boolean)`, `sondages.delete_poll(uuid)` : admin de son CSE ; journalisées (`create_poll`, `update_poll`, `close_poll`, `reopen_poll`, `delete_poll`) ;
  - aide RLS `sondages_private.in_my_org(uuid)`.
- **Lectures applicatives** : uniquement par `get_polls` (aucune lecture directe de table) ; la base filtre sur le CSE de l'appelant.
- **Garde** : `exigerModule("sondages")` sur chaque layout, page et action ; `/sondages/admin` et ses actions exigent en plus le rôle admin (sinon « introuvable »).

## 5. Écrans

- **Accueil** : tuile **Sondages** (orange mandarine, pictogramme urne `Vote`, tokens `--mod-sondages-*`), après Jargo, si le module est actif.
- **`/sondages`** (salariés) : « À vous de voter », « Vous avez voté », « Sondages terminés ». Carte : état (« Vote jusqu'au samedi 12 décembre inclus », « Sondage clos »), nombre de votants, choix (boutons radio ou cases), « Voter » ; puis résultats (barres orange, pourcentage des votants, « Votre choix ») ou la raison s'ils sont cachés ; « Modifier mon vote » / « Retirer mon vote ». Les admins ont un lien « Gérer les sondages ».
- **`/sondages/admin`** (cadre de l'administration) : en cours, terminés, nombre de votants ; « Nouveau sondage » ; page d'un sondage : résultats, « Clore » / « Rouvrir », modification, suppression avec confirmation.
- **Administration** : lien « Sondages » dans la navigation de `/admin` si le module est actif.

## 6. Impact

- **Isolation entre CSE** : aucune donnée partagée ; testé dans les deux sens (lecture, vote, modification, clôture, suppression).
- **Migration de Kollex** : aucun impact (tables propres au HUB, rien ne touche `organizations` ni `memberships`).
- **Socle** : `platform.modules` gagne une ligne (`40_modules_purges` mis à jour). `supabase/config.toml` expose `sondages` ; **sur hub-dev, ajouter `sondages` aux schémas exposés juste après avoir lancé la migration** (le schéma n'existe qu'ensuite ; `docs/supabase-setup.md`).
- Pas de tâche pg_cron (la fin d'un sondage est calculée à la lecture).
- Seed local : Sondages activé sur demo-a (tests e2e 07 et 08 : trois tuiles).

## 7. À confirmer par Lucas

1. Vote secret, y compris pour l'admin (il ne voit que les totaux).
2. Résultats pour les salariés : après le vote ou à la clôture, au choix de l'admin pour chaque sondage.
3. Vote modifiable et retirable tant que le sondage est ouvert.
4. Choix figés après le premier vote.
5. Sondages visibles par tous les membres du CSE (pas de ciblage par entité) ; pas de notification à la publication.

## 8. Tests

- `supabase/tests/81_sondages.test.sql` (104 contrôles) : listes fermées (tables, droits, fonctions), RLS partout, clés composites, contrôles de `save_poll`, vote simple et multiple, changement et retrait du vote, visibilité des résultats (après le vote, à la clôture, admin), clôture, date de fin passée, réouverture, choix figés, isolation A/B, compte sans CSE, anon, super-admin, départ d'un membre, module suspendu, suppression, journal.
- `tests/unit/sondages.test.ts` (règles), `modules.test.ts` (tuile), `design-tokens.test.ts` (contrastes de la brique).
- `tests/e2e/19-sondages.spec.ts` : création, vote, changement de vote, totaux côté admin, clôture, suppression ; demo-b sans accès.

## 9. Vérification manuelle (Lucas, sur hub-dev, après fusion)

1. Supabase, projet **hub-dev** (pas Kollek-dev) → **SQL Editor** → coller le fichier `migrations-hub-dev/5-migration-28-sondages.sql` → **Run**. Il crée le module (et le schéma `sondages`) et l'active sur demo-a (dernière ligne, à retirer si besoin).
2. Puis **Project Settings → Data API → Exposed schemas** : ajouter `sondages` (il n'apparaît dans la liste qu'une fois le SQL lancé), **Save**.
3. Sur `demo-a.hub.bressia.fr`, connecté comme **admin** : la tuile **Sondages** (orange) apparaît sur l'accueil. Administration → **Sondages** → **Nouveau sondage** : « Quelle sortie en janvier ? », choix Bowling, Karting, Escape game → **Publier le sondage**.
4. Dans un autre navigateur, connecté comme **membre** de demo-a : tuile Sondages → cocher « Karting » → **Voter** : « Vous avez voté », les barres s'affichent (100 % Karting).
5. **Modifier mon vote** → Bowling → **Enregistrer mon vote** : les barres changent.
6. Côté admin, ouvrir le sondage : 1 votant, les pourcentages ; les choix ne sont plus modifiables. **Clore le sondage** : côté membre (recharger), le sondage passe dans « Sondages terminés ».
7. Créer un 2ᵉ sondage « Cadeau de Noël » avec « À la clôture seulement » : le membre vote et voit « Les résultats seront affichés à la clôture du sondage. »
8. Ouvrir `demo-b.hub.bressia.fr/sondages` avec un compte de demo-b : « Page introuvable ».
9. **Supprimer le sondage** → confirmer : il disparaît des deux côtés.
