# Annonce du CSE — bandeau « Message du CSE » sur l'accueil

## Demande (Lucas, 07/12/2026)
Au-dessus de « Vos applications », un admin du CSE peut diffuser un message aux salariés, dans un bandeau qui ne s'affiche que si un message est défini.

## Ce qui est fait
- **Migration 21** (`20261221000021_annonce_cse.sql`) :
  - table `platform.announcements` : une ligne par CSE qui a un message en cours (`org_id` clé, `message` 1 à 500 caractères, `updated_by` membre du même CSE par FK composite, `updated_at`) ;
  - lecture : membres de leur CSE (GRANT select + politique RLS), super-admin tout ; anon : rien ;
  - écriture uniquement par `platform.set_announcement(p_message text)` (security definer, `search_path` vide) : admin de son CSE ; texte nettoyé (blancs autour, fins de ligne) ; texte vide ou null = effacer ; journal (`set_announcement` avec le texte, `clear_announcement`).
  - **Nouvelle exception advisor 0029** (`authenticated`) : `set_announcement`, ajoutée aux listes fermées de `10_isolation` et `20_org_public`.
  - Table propre au HUB : aucun impact sur la future migration de Kollex (`organizations` inchangée).
- **Accueil** (`src/app/page.tsx`) : bandeau `BandeauAnnonce` entre l'en-tête du CSE et « Vos applications », pour les membres connectés seulement. Carte blanche du HUB, trait et icône à la couleur du CSE (le message vient du CSE), texte brut (sauts de ligne gardés, aucun HTML), date de publication.
- **Administration** : page `/admin/annonce` (lien « Message » dans la navigation) : message en cours, auteur et date, zone de texte avec compteur (500 max), « Publier sur l'accueil » / « Mettre à jour le message », « Retirer le message ».
- Lecture filtrée explicitement sur l'`org_id` du CSE résolu (`src/lib/annonce.ts`, page admin), contrôlé par `tests/unit/lectures-cse.test.ts`.
- Tests : `supabase/tests/26_annonce.test.sql` (droits, isolation, nettoyage, longueur, effacement, journal, auteur parti), listes fermées mises à jour (`01_schema`, `10_isolation`, `20_org_public`, jeu d'essai), e2e `tests/e2e/16-annonce.spec.ts` (publier, voir, modifier, retirer ; invisible sur un autre CSE, super-admin compris, et pour un visiteur).

## Choix faits sans décision explicite (à confirmer)
- Message en texte brut, 500 caractères au plus, sans lien cliquable ni mise en forme.
- Visible des membres connectés seulement (pas sur l'accueil d'un visiteur non connecté).
- Pas de date de fin automatique : le message reste jusqu'à ce qu'un admin le retire.

## Vérification manuelle (hub-dev, après fusion et migration 21)
1. Se connecter sur `demo-a.<domaine>` avec un compte admin : pas de bandeau au-dessus de « Vos applications ».
2. Administration → « Message » : écrire un message de deux lignes, « Publier sur l'accueil ».
3. Revenir à l'accueil : le bandeau « Message du CSE » s'affiche au-dessus de « Vos applications », avec les deux lignes et la date.
4. Se connecter avec un membre de demo-a (autre navigateur) : même bandeau.
5. Ouvrir `demo-b.<domaine>` avec un compte de demo-b : pas de bandeau.
6. Administration → « Message » → « Retirer le message » : le bandeau disparaît de l'accueil.
