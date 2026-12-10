# Comptes rendus — rubrique REUNIONS (espace officiel « Votre CSE », partie 3 : PV et comptes rendus)

Statut : **réalisé sur la branche, en attente de relecture de Lucas (PR)**. Les règles de la section 2 sont des choix par défaut à confirmer (section 7). Rien n'est appliqué sur hub-dev avant fusion.

## 1. Demande (Lucas, 09/12/2026)

> Comptes rendus / PV des réunions : le CSE doit de toute façon les porter à la connaissance des salariés. En faire une bibliothèque consultable est un vrai argument pour les élus.

Troisième partie de l'espace officiel (après « Vos élus » et les élections, PR 35). Décision de Lucas (09/12/2026) : **rubrique par rubrique**, chaque partie est une brique activable séparément, réunie sur l'accueil dans la section « Votre CSE ».

## 2. Règles (choix par défaut)

- Un compte rendu : **titre**, **date de la réunion**, **type** (réunion ordinaire, extraordinaire, CSSCT, autre), **résumé ou ordre du jour** (texte, 5 000 caractères au plus) et/ou **PDF** (3,5 Mo au plus). Il faut au moins l'un des deux.
- Publié par les **admins** du CSE ; visible par les **membres connectés** du CSE seulement, rubrique active.
- Bibliothèque : du plus récent au plus ancien, **regroupée par année** ; **recherche** dans les titres et les résumés (sans tenir compte des accents ni des majuscules, tous les mots) ; **filtres** par type et par année. Le contenu des PDF n'est pas indexé en v1 (le résumé sert à la recherche ; l'assistant IA de la partie 5 pourra lire les PDF).
- PDF ouvert dans un nouvel onglet par un lien signé valable une heure.
- Date de réunion : passée ou à venir (jusqu'à un an), pour publier un ordre du jour avant la réunion.

## 3. Modèle de données (migration 33 : `20261231000033_reunions.sql`)

Module du catalogue (`platform.modules` : `reunions`, « Comptes rendus ») ; rubrique (`MODULES_RUBRIQUES`) et rubrique officielle (`RUBRIQUES_OFFICIELLES`, après « Vos élus »), pas de tuile.

- `reunions.minutes` : `org_id`, `title`, `meeting_date`, `kind`, `summary`, `file_path` (dossier du CSE, vérifié), auteur membre du même CSE (FK composite, `set null` au départ) ; au moins un PDF ou un résumé (contrainte).
- Bucket privé **`reunions-documents`** (PDF, 10 Mo), un dossier par CSE.

## 4. Sécurité

- **Droits** : `anon` rien ; `authenticated` **lit** `minutes` ; aucune écriture directe ; `service_role` rien.
- **RLS** : CSE de l'appelant **et** rubrique active ; super-admin : tout.
- **Storage** : lecture par les membres du CSE (rubrique active) ; dépôt et suppression par ses admins ; super-admin lecture et suppression (`supprimerClient` vide aussi ce bucket).
- **Fonctions pour `authenticated`** (security definer, `search_path` vide) — **exceptions voulues de l'advisor 0029**, liste fermée contrôlée par `85_reunions.test.sql` : `reunions.save_minutes`, `reunions.delete_minutes`. Admin de son CSE, rubrique active, journalisées (`create_minutes`, `update_minutes`, `delete_minutes`).
- **Lectures applicatives** : filtrées sur `org_id` du CSE de la session (`src/lib/reunions.ts`, contrôlé par `lectures-cse.test.ts`).
- **Garde** : `exigerModule("reunions")` sur le layout et la page `/reunions` ; `/admin/reunions` et ses actions : admin + rubrique active (sinon « introuvable »).
- PDF : contrôlé par son contenu (`%PDF-`), nom aléatoire dans le dossier du CSE ; l'ancien fichier est supprimé quand il est remplacé ou retiré.

## 5. Écrans

- **Accueil** : carte **« Comptes rendus »** dans la section « Votre CSE », après « Vos élus » (même couleur ardoise).
- **`/reunions`** : recherche, filtres Type et Année (formulaire simple, fonctionne sans JavaScript), nombre de résultats et « Tout afficher », comptes rendus par année (date, type, résumé replié s'il est long, bouton « Ouvrir le PDF »). Les admins ont un lien « Gérer les comptes rendus ».
- **`/admin/reunions`** : liste, « Nouveau compte rendu », fiche (modifier, remplacer ou retirer le PDF, supprimer avec confirmation). Lien « Comptes rendus » dans la navigation de l'administration si la rubrique est active.

## 6. Impact

- **Isolation entre CSE** : aucune donnée partagée ; testé dans les deux sens (lecture, écriture, PDF d'un autre dossier refusé, dépôt chez un autre CSE refusé).
- **Migration de Kollex** : aucun impact (table propre au HUB).
- **Socle** : `platform.modules` gagne une ligne (`40_modules_purges` mis à jour). `supabase/config.toml` expose `reunions` ; **sur hub-dev, ajouter `reunions` aux schémas exposés juste après avoir lancé la migration** (`docs/supabase-setup.md`).
- Pas de tâche pg_cron. Seed local : rubrique activée sur demo-a.

## 7. À confirmer par Lucas

1. Quatre types de réunion : ordinaire, extraordinaire, CSSCT, autre.
2. PDF et/ou résumé (au moins l'un des deux) ; la recherche porte sur les titres et les résumés, pas sur le texte des PDF.
3. Visible de tous les salariés connectés (pas de compte rendu réservé aux élus).

## 8. Tests

- `supabase/tests/85_reunions.test.sql` (47 contrôles) : listes fermées (tables, droits, fonctions), RLS, lecture A/B, super-admin, compte sans CSE, anon, création (nettoyage, auteur, journal), refus (ni PDF ni résumé, titre, type, date, PDF d'un autre CSE ou non PDF), modification (ancien PDF renvoyé), CSE B intouchable, suppression, bucket privé par dossier, rubrique suspendue, CSE supprimé.
- `tests/unit/reunions.test.ts` (règles du formulaire, filtres d'adresse, recherche sans accents, tri et regroupement par année), `modules.test.ts` (rubrique officielle, pas de tuile, ordre).
- `tests/e2e/23-reunions.spec.ts` : publication avec PDF, refus sans PDF ni résumé, publication avec résumé, carte de l'accueil, bibliothèque, recherche, filtre, membre sans accès à l'admin, retrait du PDF, suppression ; demo-b et visiteur sans accès.

## 9. Vérification manuelle (Lucas, sur hub-dev, après fusion)

1. Supabase, projet **hub-dev** (pas Kollek-dev) → **SQL Editor** → coller le fichier `migrations-hub-dev/9-migration-33-reunions.sql` → **Run** (après les fichiers 7 et 8). Il crée la rubrique (schéma `reunions`, bucket des PDF) et l'active sur demo-a.
2. **Project Settings → Data API → Exposed schemas** : ajouter `reunions`, **Save**.
3. Sur `demo-a`, connecté comme **admin** : Administration → **Comptes rendus** → **Nouveau compte rendu** : « Réunion de janvier », une date, Réunion ordinaire, un PDF → **Publier le compte rendu**.
4. Un 2ᵉ sans PDF : « CSSCT », type CSSCT, **Publier** → message « Ajoutez le PDF du compte rendu ou un résumé. » ; écrire « Télétravail et sécurité » dans le résumé → **Publier**.
5. Dans un autre navigateur, connecté comme **membre** de demo-a : accueil → section **Votre CSE** → carte **Comptes rendus**. Les deux comptes rendus apparaissent sous leur année ; **Ouvrir le PDF** ouvre le fichier.
6. Rechercher « teletravail » (sans accent) → seul le 2ᵉ reste ; « Tout afficher » ; filtre Type « CSSCT » → seul le 2ᵉ.
7. Côté admin, ouvrir le 1er → cocher **Retirer le PDF** → **Enregistrer** : refusé tant qu'il n'y a pas de résumé ; ajouter un résumé → enregistré ; puis **Supprimer le compte rendu** → il disparaît chez le membre.
8. Sur demo-b (rubrique non activée) : pas de carte « Comptes rendus », `/reunions` affiche « introuvable ».
