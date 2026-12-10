# Vos droits — rubrique DROITS (espace officiel « Votre CSE », partie 4 : questions-réponses et documents)

Statut : **réalisé sur la branche, en attente de relecture de Lucas (PR)**. Les règles de la section 2 sont des choix par défaut à confirmer (section 7). Rien n'est appliqué sur hub-dev avant fusion.

## 1. Demande (Lucas, 09/12/2026)

> FAQ droits salariés : mutuelle, congés, accords d'entreprise, sous forme de documents ou de Q&R. Ça se prête bien à un assistant IA alimenté par les documents du CSE.

Quatrième partie de l'espace officiel, après « Vos élus » (PR 35) et « Comptes rendus » (PR 38). Décision de Lucas (09/12/2026) : **rubrique par rubrique**. L'assistant IA est la partie 5 : il s'appuiera sur ces fiches et sur les comptes rendus ; son fournisseur reste à choisir avec Lucas.

## 2. Règles (choix par défaut)

- Une **fiche** : un **thème**, une **question** (ou le titre d'un document), une **réponse** (texte, 8 000 caractères au plus) et/ou un **document PDF** (3,5 Mo au plus). Il faut au moins la réponse ou le document.
- Six thèmes, dans cet ordre : Mutuelle et prévoyance, Congés et absences, Temps de travail, Salaire et primes, Accords d'entreprise, Autres questions.
- Publiée par les **admins** du CSE ; visible par les **membres connectés** du CSE seulement, rubrique active.
- Page : fiches **regroupées par thème** (thèmes vides absents), questions dépliables ; **recherche** dans les questions et les réponses (sans accents ni majuscules, tous les mots ; les réponses trouvées sont dépliées d'office) ; **filtre** par thème. Le texte des PDF n'est pas indexé (ce sera le rôle de l'assistant IA).
- Phrase d'aide : « Une question sans réponse ici ? Contactez vos élus. »

## 3. Modèle de données (migration 34 : `20261231000034_droits.sql`)

Module du catalogue (`platform.modules` : `droits`, « Vos droits ») ; rubrique (`MODULES_RUBRIQUES`) et rubrique officielle (`RUBRIQUES_OFFICIELLES`, après « Comptes rendus »), pas de tuile.

- `droits.entries` : `org_id`, `topic`, `title`, `body`, `file_path` (dossier du CSE, vérifié), auteur membre du même CSE (FK composite, `set null` au départ) ; au moins une réponse ou un PDF (contrainte).
- Bucket privé **`droits-documents`** (PDF, 10 Mo), un dossier par CSE.

## 4. Sécurité

- **Droits** : `anon` rien ; `authenticated` **lit** `entries` ; aucune écriture directe ; `service_role` rien.
- **RLS** : CSE de l'appelant **et** rubrique active ; super-admin : tout.
- **Storage** : lecture par les membres du CSE (rubrique active) ; dépôt et suppression par ses admins ; super-admin lecture et suppression (`supprimerClient` vide aussi ce bucket).
- **Fonctions pour `authenticated`** (security definer, `search_path` vide) — **exceptions voulues de l'advisor 0029**, liste fermée contrôlée par `86_droits.test.sql` : `droits.save_entry`, `droits.delete_entry`. Admin de son CSE, rubrique active, journalisées (`create_rights_entry`, `update_rights_entry`, `delete_rights_entry`).
- **Lectures applicatives** : filtrées sur `org_id` du CSE de la session (`src/lib/droits.ts`, contrôlé par `lectures-cse.test.ts`).
- **Garde** : `exigerModule("droits")` sur le layout et la page `/droits` ; `/admin/droits` et ses actions : admin + rubrique active (sinon « introuvable »).
- PDF : contrôlé par son contenu (`%PDF-`), nom aléatoire dans le dossier du CSE ; l'ancien fichier est supprimé quand il est remplacé ou retiré.

## 5. Écrans

- **Accueil** : carte **« Vos droits »** dans la section « Votre CSE », après « Comptes rendus » (même couleur ardoise).
- **`/droits`** : recherche et filtre Thème (formulaire simple, fonctionne sans JavaScript), fiches par thème (question dépliable, réponse, « Ouvrir le document »). Les admins ont un lien « Gérer les fiches ».
- **`/admin/droits`** : fiches par thème, « Nouvelle fiche », fiche (modifier, remplacer ou retirer le PDF, supprimer avec confirmation). Lien « Vos droits » dans la navigation de l'administration si la rubrique est active.

## 6. Impact

- **Isolation entre CSE** : aucune donnée partagée ; testé dans les deux sens (lecture, écriture, PDF d'un autre dossier refusé, dépôt chez un autre CSE refusé).
- **Migration de Kollex** : aucun impact (table propre au HUB).
- **Socle** : `platform.modules` gagne une ligne (`40_modules_purges` mis à jour). `supabase/config.toml` expose `droits` ; **sur hub-dev, ajouter `droits` aux schémas exposés juste après avoir lancé la migration** (`docs/supabase-setup.md`).
- Pas de tâche pg_cron. Seed local : rubrique activée sur demo-a.

## 7. À confirmer par Lucas

1. Les six thèmes proposés (et leur ordre).
2. Réponse et/ou document ; la recherche porte sur les questions et les réponses, pas sur le texte des PDF.
3. Visible de tous les salariés connectés.

## 8. Tests

- `supabase/tests/86_droits.test.sql` (47 contrôles) : listes fermées (tables, droits, fonctions), RLS, lecture A/B, super-admin, compte sans CSE, anon, création (nettoyage, auteur, journal), refus (ni réponse ni PDF, question vide, thème inconnu, réponse trop longue, PDF d'un autre CSE ou non PDF), modification (ancien PDF renvoyé), CSE B intouchable, suppression, bucket privé par dossier, rubrique suspendue, CSE supprimé.
- `tests/unit/droits.test.ts` (règles du formulaire, filtres d'adresse, recherche sans accents, ordre des thèmes), `modules.test.ts` (rubrique officielle, pas de tuile, ordre).
- `tests/e2e/24-droits.spec.ts` : question-réponse, document refusé sans PDF puis publié, carte de l'accueil, thèmes, réponse dépliable, recherche, filtre, membre sans accès à l'admin, modification, suppression ; demo-b et visiteur sans accès.

## 9. Vérification manuelle (Lucas, sur hub-dev, après fusion)

1. Supabase, projet **hub-dev** (pas Kollek-dev) → **SQL Editor** → coller le fichier `migrations-hub-dev/10-migration-34-droits.sql` → **Run**. Il crée la rubrique (schéma `droits`, bucket des documents) et l'active sur demo-a.
2. **Project Settings → Data API → Exposed schemas** : ajouter `droits`, **Save**.
3. Sur `demo-a`, connecté comme **admin** : Administration → **Vos droits** → **Nouvelle fiche** : thème « Congés et absences », question « Enfant malade : combien de jours ? », une réponse → **Publier la fiche**.
4. Une 2ᵉ fiche : thème « Accords d'entreprise », titre « Accord télétravail », sans réponse → **Publier** : message « Écrivez la réponse ou ajoutez un document PDF. » ; ajouter un PDF → **Publier**.
5. Dans un autre navigateur, connecté comme **membre** de demo-a : accueil → section **Votre CSE** → carte **Vos droits**. Les deux thèmes apparaissent ; cliquer sur la question déplie la réponse ; **Ouvrir le document** ouvre le PDF.
6. Rechercher « teletravail » (sans accent) → seul l'accord reste ; « Tout afficher » ; filtre Thème « Congés et absences » → seule la question.
7. Côté admin, modifier la réponse → **Enregistrer** ; puis **Supprimer la fiche** → elle disparaît chez le membre.
8. Sur demo-b (rubrique non activée) : pas de carte « Vos droits », `/droits` affiche « introuvable ».
