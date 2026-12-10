# Vos élus — rubrique ELUS (espace officiel « Votre CSE », parties 1 et 2 : élus, élections)

Statut : **réalisé sur la branche, en attente de relecture de Lucas (PR)**. Les règles de la section 2 sont des choix par défaut à confirmer (section 7). Rien n'est appliqué sur hub-dev avant fusion.

## 1. Demande (Lucas, 09/12/2026)

> Je veux intégrer un espace plus formel où les salariés retrouvent :
> - Liste des élus (qui sont mes élus : trombinoscope, commissions, contact direct), date des élections, liste des candidats aux élections…
> - Comptes rendus / PV des réunions…
> - FAQ droits salariés : mutuelle, congés, accords d'entreprise… avec un assistant IA alimenté par les documents du CSE.

Découpage proposé : **1. Vos élus** (migration 31) et **2. Élections et candidats** (migration 32), réunis dans la même PR (même rubrique, même page) après le « enchaîne » de Lucas ; 3. Comptes rendus et PV ; 4. Vos droits (Q&R + documents) ; 5. Assistant IA (fournisseur à valider avec Lucas).

Décision de Lucas (09/12/2026) : **rubrique par rubrique** — chaque partie est une brique activable séparément, réunies sur l'accueil sous une section « Votre CSE ».

## 2. Règles (choix par défaut)

- Les élus sont des **fiches saisies par l'admin**, sans lien obligatoire avec un compte (un élu peut ne pas s'être encore connecté).
- Fiche : prénom et nom ; **mandat** (titulaire, suppléant, représentant syndical) ; **fonction** libre (Secrétaire, Trésorière, Référent harcèlement…) ; collège ; syndicat ou liste ; poste, service ou site ; **e-mail et téléphone** affichés aux salariés (facultatifs : seulement si l'élu l'accepte) ; **photo** (facultative, sinon les initiales).
- Trombinoscope rangé par mandat ; dans chaque mandat, les élus qui ont une fonction d'abord, puis par nom.
- **Commissions** : nom, rôle, membres (élus du CSE), au plus **une présidence** choisie parmi les membres. Retirer un élu le retire de ses commissions.
- **Contact du CSE** : e-mail, téléphone, local, permanences ; tout vide = bloc absent.
- Visible par les **membres connectés** du CSE seulement, rubrique active.

## 3. Modèle de données (migration 31 : `20261231000031_elus.sql`)

Module du catalogue (`platform.modules` : `elus`, « Élus ») ; rubrique (`MODULES_RUBRIQUES`) et rubrique officielle (`RUBRIQUES_OFFICIELLES`), pas de tuile.

- `elus.representatives` : `org_id`, `full_name`, `mandate`, `office`, `college`, `union_name`, `job_title`, `email`, `phone`, `photo_path` (dossier du CSE, vérifié), auteur membre du même CSE (FK composite, `set null` au départ).
- `elus.commissions` : `org_id`, `name` (unique par CSE), `description`.
- `elus.commission_members` : `(commission_id, org_id)` et `(representative_id, org_id)` en FK composites (commission et élu du **même CSE**), `is_chair` (index unique partiel : un seul président).
- `elus.contacts` : une ligne par CSE.
- Bucket privé **`elus-photos`** (3 Mo, JPEG/PNG/WebP), un dossier par CSE.

## 4. Sécurité

- **Droits** : `anon` rien ; `authenticated` **lit** les quatre tables ; aucune écriture directe ; `service_role` rien.
- **RLS** : CSE de l'appelant **et** rubrique active ; super-admin : tout (comme le socle).
- **Storage** : lecture par les membres du CSE (rubrique active) ; dépôt et suppression par ses admins ; super-admin lecture et suppression (nettoyage d'un client supprimé, migration 25 : `supprimerClient` vide aussi ce bucket).
- **Fonctions pour `authenticated`** (security definer, `search_path` vide) — **exceptions voulues de l'advisor 0029**, liste fermée contrôlée par `83_elus.test.sql` : `elus.save_representative`, `elus.delete_representative`, `elus.save_commission`, `elus.delete_commission`, `elus.save_contact`. Toutes : admin de son CSE, rubrique active, journalisées (`create_/update_/delete_representative`, `create_/update_/delete_commission`, `update_cse_contact` ; le journal ne contient pas le nom des élus).
- **Lectures applicatives** : filtrées sur `org_id` du CSE de la session (`src/lib/elus.ts`, contrôlé par `lectures-cse.test.ts`).
- **Garde** : `exigerModule("elus")` sur le layout et la page `/elus` ; `/admin/elus` et ses actions : admin + rubrique active (sinon « introuvable »).
- Liens de contact : `mailto:` et `tel:` construits seulement pour des valeurs valides.

## 5. Écrans

- **Accueil** : section **« Votre CSE »** (« Votre entreprise » pour une société), après « Mes avantages », avec une carte par rubrique active (aujourd'hui « Vos élus »). Couleur **ardoise** commune à l'espace officiel (tokens `--mod-cse-*`, contrastes testés).
- **`/elus`** : contact du CSE, trombinoscope (Titulaires, Suppléants, Représentants syndicaux), commissions (rôle, présidence, membres). Les admins ont un lien « Gérer les élus ».
- **`/admin/elus`** : élus par mandat, commissions, formulaire du contact ; pages « Nouvel élu », fiche d'un élu (modifier, retirer), « Nouvelle commission », fiche d'une commission (modifier, supprimer). Lien « Élus » dans la navigation de l'administration si la rubrique est active.

## 6. Impact

- **Isolation entre CSE** : aucune donnée partagée ; testé dans les deux sens (lecture, écriture, commission mixte refusée par la base et par la clé composite, photos).
- **Migration de Kollex** : aucun impact (tables propres au HUB, rien ne touche `organizations` ni `memberships`).
- **Socle** : `platform.modules` gagne une ligne (`40_modules_purges` mis à jour). `supabase/config.toml` expose `elus` ; **sur hub-dev, ajouter `elus` aux schémas exposés juste après avoir lancé la migration** (`docs/supabase-setup.md`).
- Pas de tâche pg_cron.
- Seed local : rubrique activée sur demo-a.

## 7. À confirmer par Lucas

1. Fiches saisies par l'admin, sans lien avec un compte.
2. Mandats proposés : titulaire, suppléant, représentant syndical ; fonction en texte libre.
3. Contact des élus (e-mail, téléphone) visible de tous les salariés connectés, quand l'admin le renseigne.
4. Une seule présidence par commission.
5. Section « Votre CSE » placée après « Mes avantages » sur l'accueil.

## 8. Tests

- `supabase/tests/83_elus.test.sql` (92 contrôles) : listes fermées (tables, droits, fonctions), RLS, lecture A/B, super-admin, compte sans CSE, anon, élus (création, nettoyage, refus, modification, photo d'un autre CSE refusée, ancienne photo renvoyée, suppression), commissions (membres du même CSE, président parmi les membres, nom unique, remplacement des membres, clé composite), contact (enregistré, vidé), photos (bucket privé, dossier du CSE), départ d'un membre, rubrique suspendue ou absente, CSE supprimé.
- `tests/unit/elus.test.ts` (règles, liens de contact, initiales, ordre), `modules.test.ts` (rubrique officielle, pas de tuile, charte), `design-tokens.test.ts` (contrastes de l'ardoise).
- `tests/e2e/22-elus.spec.ts` : contact, deux élus dont un avec photo, commission présidée, accueil, page, modification, retrait ; demo-b et visiteur sans accès.

## 9. Vérification manuelle (Lucas, sur hub-dev, après fusion)

1. Supabase, projet **hub-dev** (pas Kollek-dev) → **SQL Editor** → coller le fichier `migrations-hub-dev/7-migration-31-elus.sql` → **Run**. Il crée la rubrique (et le schéma `elus`, le bucket des photos) et l'active sur demo-a (dernière ligne, à retirer si besoin).
2. Puis **Project Settings → Data API → Exposed schemas** : ajouter `elus` (il n'apparaît dans la liste qu'une fois le SQL lancé), **Save**.
3. Sur `demo-a.hub.bressia.fr`, connecté comme **admin** : Administration → **Élus**. Remplir « Contacter le CSE » (e-mail, local, permanences) → **Enregistrer le contact**.
4. **Nouvel élu** : votre nom, Titulaire, fonction « Secrétaire », une photo, un e-mail → **Ajouter l'élu**. Ajouter un 2ᵉ élu en Suppléant.
5. **Nouvelle commission** : « Commission restauration », cocher les deux élus, Présidence : le premier → **Créer la commission**.
6. Dans un autre navigateur, connecté comme **membre** de demo-a : sur l'accueil, la section **Votre CSE** (sous « Mes avantages ») montre la carte **Vos élus** → la page affiche le contact, la photo, la fonction, la commission et sa présidence. Cliquer sur l'e-mail ouvre la messagerie.
7. Côté admin, retirer le 2ᵉ élu : il disparaît de la page et de la commission.
8. Sur demo-b (rubrique non activée) : aucune section « Votre CSE », `/elus` affiche « introuvable ».

## 10. Élections et candidats (migration 32 : `20261231000032_elections.sql`)

Demande : « date des élections, liste des candidats aux élections ». Même rubrique (`elus`), même page `/elus`, mêmes droits.

**Règles (choix par défaut, à confirmer)**
- L'admin crée une **élection** : titre, date du 1er tour, date du 2nd tour (facultative), modalités, lien d'information ou de vote (https).
- Pour chaque élection, des **listes de candidats** : nom (syndicat ou liste), collège, candidats **titulaires** et **suppléants** saisis un par ligne dans l'ordre de la liste (« Prénom Nom, poste »), **profession de foi en PDF** (3,5 Mo au plus).
- Côté salariés : bloc de l'élection sur « Vos élus » (état « À venir / En cours / Terminée », dates, modalités, listes, lien vers la profession de foi) ; affiché jusqu'à **30 jours après le dernier tour**. La carte « Vos élus » de l'accueil affiche « Élections le … » tant que l'élection n'est pas passée.
- Pas de vote dans le HUB (le scrutin se fait par le prestataire ou à l'urne : on donne le lien).

**Base** : `elus.elections`, `elus.candidate_lists` (FK composite vers l'élection du même CSE), `elus.candidates` (FK composite vers la liste du même CSE, rang par candidature) ; bucket privé **`elus-documents`** (PDF, un dossier par CSE ; servira aussi aux comptes rendus). Fonctions (exceptions advisor 0029, liste fermée dans `83_elus.test.sql`) : `elus.save_election`, `elus.delete_election`, `elus.save_candidate_list`, `elus.delete_candidate_list` (admin, rubrique active, journalisées). Suppression d'un client : documents retirés du stockage.

**Tests** : `supabase/tests/84_elections.test.sql` (51 contrôles), `tests/unit/elections.test.ts`, e2e `22-elus.spec.ts` (élection, liste et PDF, accueil, page, suppression).

**Vérification manuelle (hub-dev, après fusion)**
1. SQL Editor de **hub-dev** : coller `migrations-hub-dev/8-migration-32-elections.sql` → **Run** (après le fichier 7). Pas de nouveau schéma à exposer.
2. Administration → **Élus** → **Nouvelle élection** : « Élections du CSE 2027 », 1er tour dans 2 mois, 2nd tour 15 jours après → **Créer l'élection**.
3. **Nouvelle liste** : « Liste unie », collège « Cadres », deux titulaires (un par ligne), un suppléant, un PDF → **Ajouter la liste**.
4. Comme membre : la carte « Vos élus » de l'accueil affiche « Élections le … » ; la page montre l'élection, la liste et le lien « Profession de foi (PDF) », qui ouvre le fichier.
5. Supprimer l'élection : elle disparaît de la page.
