# Plan — Tuile Kollex sur l'accueil du HUB

Demande de Lucas (06/12/2026) : ajouter une « carte » Kollex comme PRONOS et JARGO, en
première position, qui ouvre kollex.fr dans un nouvel onglet.

## Fait
- `src/lib/modules-regles.ts` : `MODULES_EXTERNES = { kollex: "kollex.fr" }`.
  `tuilesModules` place les modules externes actifs en premier, puis les modules qui ont
  une page. Le nom vient du catalogue (`platform.modules` : « Kollex »).
- `src/app/page.tsx` : une tuile externe est un `<a target="_blank" rel="noopener noreferrer">`,
  même style que les autres, icône « lien externe » et texte lu « (nouvel onglet) ».
- `supabase/seed.sql` (local et CI uniquement) : Kollex activé sur demo-a.
- Tests : unitaires (`tests/unit/modules.test.ts`), e2e (`07-modules`, `08-super-admin`) ;
  le contraste AA de l'accueil membre de demo-a (`09-contraste`) couvre la nouvelle tuile.

## Lien vers le sous-domaine Kollex du CSE (demande de Lucas, 06/12/2026)
La tuile ouvre `https://<sous-domaine du CSE>.kollex.fr` (demo-a → demo-a.kollex.fr),
avec le sous-domaine résolu par le proxy (`session.subdomain`), jamais calculé par la
tuile. `lienExterne` revérifie son format (`^[a-z0-9-]{3,40}$`, même règle que
`src/lib/tenant.ts`) : sinon pas de tuile. Hypothèse : un CSE a le même sous-domaine
sur le HUB et sur Kollex (à aligner lors de la migration de Kollex).

## Décision de Lucas (06/12/2026)
La tuile suit la même règle que PRONOS et JARGO : elle n'apparaît que si le module
`kollex` est activé pour le CSE (`npm run module:dev -- <cse> kollex on` sur hub-dev).

## Isolation et migration de Kollex
- Aucune migration, aucun changement de droits. Lecture de `org_modules` inchangée
  (filtrée par `org_id`, sous RLS).
- Adresse sans paramètre : seul le sous-domaine du CSE courant (déjà public) part vers
  Kollex ; rien du compte (`noreferrer` : pas d'en-tête Referer).
- À la migration de Kollex dans le HUB : retirer `kollex` de `MODULES_EXTERNES` et
  l'ajouter à `MODULES_DISPONIBLES` avec son dossier `src/app/(modules)/kollex/`.
