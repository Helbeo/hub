# Plan — Tuile Kollex sur l'accueil du HUB

Demande de Lucas (06/12/2026) : ajouter une « carte » Kollex comme PRONOS et JARGO, en
première position, qui ouvre kollex.fr dans un nouvel onglet.

## Fait
- `src/lib/modules-regles.ts` : `MODULES_EXTERNES = { kollex: "https://kollex.fr" }`.
  `tuilesModules` place les modules externes actifs en premier, puis les modules qui ont
  une page. Le nom vient du catalogue (`platform.modules` : « Kollex »).
- `src/app/page.tsx` : une tuile externe est un `<a target="_blank" rel="noopener noreferrer">`,
  même style que les autres, icône « lien externe » et texte lu « (nouvel onglet) ».
- `supabase/seed.sql` (local et CI uniquement) : Kollex activé sur demo-a.
- Tests : unitaires (`tests/unit/modules.test.ts`), e2e (`07-modules`, `08-super-admin`) ;
  le contraste AA de l'accueil membre de demo-a (`09-contraste`) couvre la nouvelle tuile.

## Hypothèse (à confirmer par Lucas)
La tuile suit la même règle que PRONOS et JARGO : elle n'apparaît que si le module
`kollex` est activé pour le CSE (`npm run module:dev -- <cse> kollex on` sur hub-dev).

## Isolation et migration de Kollex
- Aucune migration, aucun changement de droits. Lecture de `org_modules` inchangée
  (filtrée par `org_id`, sous RLS).
- Adresse fixe sans paramètre : rien du CSE ni du compte ne part vers kollex.fr
  (`noreferrer` : pas d'en-tête Referer, donc pas de sous-domaine du CSE transmis).
- À la migration de Kollex dans le HUB : retirer `kollex` de `MODULES_EXTERNES` et
  l'ajouter à `MODULES_DISPONIBLES` avec son dossier `src/app/(modules)/kollex/`.
