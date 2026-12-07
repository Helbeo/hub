# Événements du CSE — section « Événements » sur l'accueil

## Demande (Lucas, 07/12/2026)
Une section Événements où l'admin crée des événements (repas, soirée…) avec la date, le lieu, le titre et une image mise en avant, et peut activer ou non les inscriptions ; s'il les active, il voit les inscrits.

## Ce qui est fait
- **Migration 20** (`20261220000020_evenements_cse.sql`), numéro pris après le 19 de l'annonce (PR 22) :
  - `platform.events` : `org_id`, titre (1 à 120), `starts_at` (saisi à l'heure de Paris), lieu (1 à 200), description facultative (2000 max), `image_path` (toujours dans le dossier du CSE), `registrations_open`, auteur membre du même CSE (FK composite) ;
  - `platform.event_registrations` : (événement, salarié) avec FK composites `(event_id, org_id)` et `(user_id, org_id)` : un salarié ne s'inscrit qu'aux événements de SON CSE ; membre retiré ou événement supprimé → inscription supprimée ;
  - lecture (GRANT select + RLS) : événements = membres du CSE (super-admin tout) ; inscriptions = la sienne, et toutes celles du CSE pour ses admins (pas le super-admin : liste nominative) ; anon : rien ;
  - écritures uniquement par des fonctions security definer (`search_path` vide) : `save_event` (créer / modifier, admin ; création dans le passé refusée ; journal `create_event` / `update_event`), `delete_event` (admin ; journal), `set_registration` (membre : s'inscrire si les inscriptions sont ouvertes, se désinscrire ; rien une fois l'événement commencé) ;
  - **Nouvelles exceptions advisor 0029** (`authenticated`) : `save_event`, `delete_event`, `set_registration`, ajoutées aux listes fermées de `10_isolation` et `20_org_public` ;
  - **Storage** : bucket privé `event-images` (JPEG, PNG, WebP, 3 Mo), un dossier par CSE (`<org_id>/<uuid>.<ext>`) ; lecture : membres du CSE (URL signées d'une heure) ; dépôt et suppression : admins du CSE ; aucune modification.
  - Tables propres au HUB : aucun impact sur la future migration de Kollex.
- **Accueil** : section « Événements » sous « Vos applications » (principe 1 : les applications d'abord), seulement s'il y a un événement à venir (un événement reste affiché 6 h après son début). Carte : image (ou pictogramme), pastille de date à la couleur du CSE, date et heure, lieu, « Détails » si description, bouton « Je m'inscris » / « Vous êtes inscrit · Me désinscrire ».
- **Administration** : lien « Événements » ; `/admin/evenements` (à venir, passés, état des inscriptions et nombre d'inscrits), `/admin/evenements/nouveau`, `/admin/evenements/[id]` (liste des inscrits, modification, suppression avec confirmation).
- Image : réduite dans le navigateur (1600 px, JPEG) avant l'envoi ; le serveur vérifie le type d'après le contenu (pas le nom) ; l'ancienne image est supprimée du bucket quand elle est remplacée ou retirée. Limite des Server Actions portée à 4 Mo (`next.config.ts`).
- Tests : `supabase/tests/27_evenements.test.sql`, listes fermées (`01_schema`, `10_isolation`, `20_org_public`, jeu d'essai), `tests/unit/evenements.test.ts`, e2e `tests/e2e/15-evenements.spec.ts`.

## Choix faits sans décision explicite (à confirmer)
- Description facultative ajoutée (programme, tarif…).
- Pas de nombre de places maximum ni de date limite d'inscription : inscription possible jusqu'au début de l'événement.
- Les salariés ne voient pas le nombre ni la liste des inscrits (seuls les admins).
- Fermer les inscriptions garde les inscrits ; un inscrit peut encore se désinscrire.
- Événements visibles par tous les membres du CSE (pas d'option par entité).

## Vérification manuelle (hub-dev, après fusion et `npm run db:push:dev`)
1. Se connecter sur `demo-a.<domaine>` avec un compte admin → Administration → « Événements » → « Nouvel événement ».
2. Remplir titre, date, heure, lieu, choisir une photo (l'aperçu s'affiche), cocher « Ouvrir les inscriptions », « Publier l'événement ».
3. Revenir à l'accueil : la section « Événements » apparaît sous « Vos applications », avec la photo, la date et le lieu.
4. Dans un autre navigateur, se connecter avec un membre de demo-a : cliquer « Je m'inscris » → « Vous êtes inscrit ».
5. Côté admin, ouvrir l'événement : le membre figure dans « Inscrits ».
6. Décocher « Ouvrir les inscriptions », enregistrer : l'inscrit reste ; le bouton « Je m'inscris » disparaît pour les autres.
7. Ouvrir `demo-b.<domaine>` avec un compte de demo-b : l'événement n'apparaît pas.
8. « Supprimer l'événement » → confirmer : il disparaît de l'accueil.
