# Plan — T6e : direction artistique de Kollex (« L'écrin ») dans le HUB

> Réponse à `docs/phases/demande-t6e.md`.

## Statut : plan validé le 05/12/2026 (décisions en section 8) ; code livré (section 12)

Kollex lu en lecture seule (`origin/main`, commit 48f5e9c), rien n'y est modifié. Sources lues : `docs/DESIGN.md`, `src/styles/design-tokens.css`, `src/app/globals.css`, `src/app/layout.tsx`, `src/components/ui/*`, `src/components/page-shell.tsx`, `src/components/session-screens.tsx`, `src/lib/theme-colors.ts`, `scripts/check-colors.mjs`, `tests/e2e/17-contraste.spec.ts`, `components.json`, usages de `motion`.

## 1. Inventaire de Kollex et classement

| Élément Kollex | Contenu | Classement |
|---|---|---|
| Principes (`DESIGN.md` §1–2, §8–9) | Interface sombre et calme, la couleur est une information, **un seul accent**, un seul bouton principal par écran, pas d'ombre ni de dégradé sur l'interface, pas d'émoji | **SOCLE** |
| Thème sombre (`design-tokens.css`, `:root`) | `--kl-bg`, `--kl-surface`, `--kl-surface-2`, `--kl-nav`, `--kl-line`, `--kl-line-strong`, `--kl-text`, `--kl-text-2`, `--kl-muted`, `--kl-danger` | **SOCLE** (valeurs identiques) |
| Thème clair `[data-theme="light"]` (admin CSE) | mêmes variables, valeurs claires | **SOCLE** (voir décision 1) |
| Accent or | `--kl-accent`, `--kl-accent-hover`, `--kl-accent-text`, `--kl-on-accent`, `--kl-focus` | **SOCLE pour les noms**, mais les **valeurs viennent de la couleur du CSE** (section 3) |
| Correspondance shadcn → tokens (`globals.css`) | `--background`, `--primary`, `--muted`, `--border`, `--ring`, `--radius`… pointent vers les `--kl-*` ; `@theme inline` expose `bg-kl-surface`, `rounded-kl-panel`… | **SOCLE** (copie) |
| Polices | Bricolage Grotesque 700/800 (titres, `--kl-font-display`), Inter 400/500/600 (texte, `--kl-font-body`), servies par `next/font/google` (aucun lien externe au chargement) | **SOCLE** |
| Échelle typographique (`ui/typography.tsx`) | `ScreenTitle` 30→40 px, `SectionTitle` 22→26 px, sur-titre 12–13 px majuscules | **SOCLE** |
| Arrondis | `--kl-radius-control` 12 px, `--kl-radius-panel` 14 px, `--kl-radius-pill` | **SOCLE** |
| Arrondis de cartes | `--kl-radius-card-sm`, `--kl-radius-card-lg` | **KOLLEX** |
| Espacements, tailles | grille de 4 px, marges 20 px mobile / 32 px+ bureau, `--kl-touch-min` 44 px, `--kl-button-h-mobile` 52 px | **SOCLE** |
| Ombres et lueurs | `--kl-shadow-card`, `--kl-shadow-card-lg`, `--kl-glow-pack` (réservées aux cartes) | **KOLLEX** |
| Raretés et pastilles de rareté | `--kl-rarity-*`, `--kl-rarity-legendary-foil`, `--kl-chip-*`, `RarityChip`, `RarityBreakdown` | **KOLLEX** |
| Composants `ui/` | `Button` (variantes default, outline, secondary, ghost, destructive, link ; tailles 44/52 px), `Card`/`Panel`, `Input`, `Label`, `StatusChip` | **SOCLE** |
| `ProgressBar` | barre 8 px, remplissage accent | SOCLE, **porté plus tard** (aucun écran du HUB n'en a besoin) |
| `BadgeIcon` | médaillon de badge | SOCLE (badges = socle `platform`), **porté avec les badges** |
| Mise en page (`page-shell.tsx`) | en-tête : nom du produit + nom du CSE, contenu centré `max-w-md` | **SOCLE** (structure) ; le mot-symbole « Kollek. » avec point or : **KOLLEX** |
| Icônes | Lucide au trait 1,75 (`svg.lucide`), jamais d'émoji | **SOCLE** |
| Focus | `:focus-visible` anneau 2 px `--kl-focus`, décalé de 2 px | **SOCLE** |
| Mouvements réduits | `prefers-reduced-motion` : animations ramenées à 0,01 ms | **SOCLE** |
| Curseur de saisie (retouches 7 et 9) | pas de curseur clignotant hors des champs | **SOCLE** |
| Animations `motion` | utilisées uniquement par les composants de jeu (ouverture du paquet, révélation, badges, récap) ; `@keyframes kl-*` (découpe, rayons) | **KOLLEX** |
| Visuels de marque | `brand/` (dos de carte, paquets, art), `docs/brand/*.svg`, icônes PWA Kollek, audio | **KOLLEX** |
| `theme-colors.ts` | seule couleur écrite (barre du navigateur, manifeste), égale à `--kl-bg`, testée | **SOCLE** (remplace `COULEUR_FOND`) |
| `scripts/check-colors.mjs` | contrôle au lint et au build : aucune couleur écrite en dur dans `src/` | **SOCLE** |
| `tests/e2e/17-contraste.spec.ts` | contraste AA vérifié par axe sur les écrans | **SOCLE** |
| Mode sombre | pas de bascule : sombre pour le joueur, clair pour l'admin | **SOCLE** (décision 1) |

## 2. Noms de variables : ceux de Kollex, tels quels

- On copie les **mêmes noms** : `--kl-*`, les classes `bg-kl-surface`, `text-kl-muted`, `rounded-kl-panel`, `font-display`, et la couche shadcn (`--background`, `--primary`…). Le préfixe `kl` est historique (Kollek) : on le garde, c'est ce qui rend la migration de Kollex sans retouche, ses composants fonctionnant tels quels dans le module.
- Fichiers : `src/styles/design-tokens.css` (copie de la partie SOCLE, mêmes valeurs) et `src/app/globals.css` (copie de la partie SOCLE). Les variables KOLLEX (raretés, pastilles, ombres de cartes, arrondis de cartes, lueur de paquet) **ne sont pas copiées** : elles arriveront avec le module.
- Les variables actuelles du HUB `--cse` et `--cse-texte` disparaissent, remplacées par les `--kl-accent*`.

## 3. Couleur du CSE = accent, calculée côté serveur

- `branding.couleur` (déjà validée : `#rrggbb` uniquement, `brandColor`) est lue côté serveur, comme aujourd'hui. Une fonction pure `accentCse(couleur, theme)` (`src/lib/accent.ts`, testée seule) calcule cinq valeurs, injectées en attribut `style` sur le conteneur de l'écran (même mécanisme qu'aujourd'hui) :

| Variable | Rôle | Calcul |
|---|---|---|
| `--kl-accent` | fond du bouton principal, trait sous le nom du CSE | la couleur du CSE telle quelle |
| `--kl-on-accent` | texte posé sur l'accent | **noir ou blanc**, celui qui contraste le plus. Garantie mathématique : au pire 4,58:1, donc AA pour toute couleur (vérifié sur toutes les couleurs). L'encre de Kollex (#10131B) ne le garantit pas (4,31:1 au pire) : elle n'est pas utilisée ici. |
| `--kl-accent-hover` | survol du bouton | couleur mélangée de 12 % vers le texte choisi, en gardant au moins 4,5:1 avec lui |
| `--kl-accent-text` | accent utilisé comme texte ou lien sur le fond | couleur éclaircie (thème sombre) ou assombrie (thème clair) **juste assez** pour 4,5:1 sur `--kl-bg` et `--kl-surface`. Exemple : le bleu de demo-a ne fait que 3,6:1 sur le fond sombre, il est donc éclairci. |
| `--kl-focus` | anneau de focus | même valeur que `--kl-accent-text` (au moins 3:1 exigé, 4,5:1 obtenu) |

- Aucune valeur n'est codée en dur pour un CSE. Le test unitaire balaie un échantillon de couleurs (dont les plus défavorables) et vérifie les seuils.
- CSE sans couleur : accent par défaut (décision 2).
- Sécurité : la couleur passe par la validation hexadécimale stricte, puis par le calcul (qui renvoie toujours `#rrggbb`) : aucune injection CSS possible.

## 4. Écrans concernés

| Écran | Changement |
|---|---|
| `/connexion` (adresse, puis code) | `EcranCse` réécrit sur le modèle de `PageShell` : en-tête (emplacement du nom du produit + nom du CSE), `Panel`, `ScreenTitle`, `Input`, `Label`, `Button` (un seul principal), messages en panneau |
| `/auth/confirmer` | idem ; « Me connecter » = seul bouton principal |
| `/bienvenue` | idem |
| Accueil | tuiles des modules en `Panel` (fond surface, arrondi 14 px, liseré accent au survol et au focus), « Administration » en bouton secondaire, « Me déconnecter » en bouton discret |
| Encadré « Ce compte n'a pas accès à ce CSE. » | `Panel` + `SectionTitle` + bouton discret, texte inchangé |
| 404 (`not-found.tsx`, rendue par React) | mêmes jetons, `ScreenTitle` |
| 404 « CSE introuvable » et 503 (HTML minimal renvoyé par le proxy) | mêmes valeurs (fond encre, texte, discret) recopiées depuis une constante générée à partir des tokens et vérifiée par test ; polices système (aucune ressource externe dans ces pages, règle actuelle maintenue) |

Effet de bord voulu : l'espace d'administration (`/admin/invitations`, `/admin/membres`, affiche) utilise les mêmes classes partagées ; il prend la DA automatiquement, en thème clair si la décision 1 est validée. L'affiche à imprimer garde son fond blanc et son QR noir sur blanc (exception nommée dans le contrôle des couleurs).

## 5. Pas de logo ni de nom définitif

- Emplacement du mot-symbole en haut à gauche (comme Kollex) : texte neutre `PRODUIT` (« HUB », constante unique `src/lib/produit.ts`), en Bricolage 800, **sans le point or** de Kollex, avec `data-testid="nom-produit"`. Le futur logo remplacera ce seul composant.
- Icône PWA : l'icône neutre actuelle est gardée. Aucune icône de Kollex n'est copiée.

## 6. Aucune modification fonctionnelle

- Textes, rôles ARIA, libellés, `data-testid` (`nom-cse`, `connecte`, `modules`, `tuile-module`, `sans-acces`…) et URL **inchangés** : les tests e2e passent **sans modifier leurs assertions**. Aucun sélecteur purement visuel n'est prévu à ce stade ; s'il en faut un, il sera justifié dans ce plan.
- Pas de migration, rien sur hub-dev ; `motion` reste installé mais inutilisé (rien de KOLLEX n'est porté).

## 7. Accessibilité et contrôles automatiques

- Focus visible partout (`:focus-visible` 2 px `--kl-focus`), zones tactiles 44 px, bouton principal 52 px sur mobile.
- **Contrôle des couleurs** : `scripts/check-colors.mjs` copié de Kollex, lancé par `npm run lint` et `npm run build`. Exceptions nommées : `src/styles/design-tokens.css`, `src/lib/theme-colors.ts` (couleur de la barre du navigateur, égale à `--kl-bg`, testée), `src/lib/accent.ts` (noir et blanc du calcul), la constante des pages du proxy, et l'affiche (QR noir sur blanc).
- **Contraste AA vérifié par axe** (`tests/e2e/09-contraste.spec.ts`, copie adaptée de Kollex) sur tous les écrans de la section 4, pour demo-a et demo-b. Nouvelle dépendance de développement : `@axe-core/playwright` (décision 3).
- `prefers-reduced-motion` respecté.

## 8. Décisions de Lucas (05/12/2026)

1. **Thèmes : oui.** Salariés en sombre, administration du CSE en clair (`data-theme="light"` sur l'espace `/admin`), sans bascule manuelle.
2. **CSE sans couleur : gris neutre**, teinte choisie : **#5F6673** (gris froid, de la famille des gris de la DA). Bouton : texte blanc, 5,8:1. Texte sur le thème clair : AA tel quel (au moins 4,9:1 sur les trois fonds). Texte sur le thème sombre : éclairci par le calcul en #8C919A (au moins 4,58:1). Contrôlé par `tests/unit/accent.test.ts`.
3. **`@axe-core/playwright` : oui** (dépendance de développement).
4. Accent du futur module Kollex : à trancher à sa migration.

## 9. Déroulé et captures avant / après

1. **Commit 1, sans changement visuel** : ajout de `tests/e2e/99-captures-da.spec.ts`. Ce test capture chaque écran de la section 4 sur demo-a (bleu) et demo-b (vert), en mobile (390 × 844) et en bureau (1440 × 900), dans `playwright-captures/da/`. Le 503 et le « CSE introuvable » sont capturés en affichant le HTML exact que renvoie le proxy. La CI de ce commit publie l'artefact **« avant »**.
2. **Commit 2 : la DA.** La CI publie le même jeu de captures, **« après »** (artefact de la CI, même nom de dossier). Je vous donne les deux liens.
3. Fin : `npm run lint`, `npm run build`, CI verte (lint, build, pgTAP, Playwright, contraste).

## 10. Isolation entre CSE et Kollex

- **Isolation** : aucun changement de données, de droits ni de lecture. La couleur d'un CSE n'est lue que pour ce CSE (même lecture qu'aujourd'hui, `get_org_public`).
- **Kollex** : aucune modification du dépôt Kollex. La migration est facilitée : mêmes noms de variables, mêmes composants `ui/`. Seule divergence assumée : les valeurs de l'accent viennent du CSE (point 4 de la section 8).

## 11. Vérification manuelle (après le code)

1. `https://demo-a.hub.bressia.fr/connexion` : fond encre, titres en Bricolage, bouton principal bleu (texte blanc), champ avec anneau bleu clair au focus (touche Tab).
2. `https://demo-b.hub.bressia.fr/connexion` : même page, bouton vert (texte noir, calculé).
3. Accueil connecté sur demo-a : tuile PRONOS en panneau, liseré bleu au survol.
4. Sur téléphone : boutons de 52 px, marges de 20 px, rien ne déborde.
5. Une adresse de CSE inexistant (`https://inconnu.hub.bressia.fr`) : page « CSE introuvable » aux couleurs de la DA.

## 12. Réalisation

- `src/styles/design-tokens.css`, `src/app/globals.css` : partie SOCLE de Kollex, mêmes noms et mêmes valeurs ; accent neutre par défaut. Les variables shadcn sont aussi redéclarées sur `[data-accent]`, le conteneur qui reçoit l'accent du CSE.
- `src/lib/accent.ts` : calcul des cinq variables d'accent ; `src/lib/theme-colors.ts` : couleurs écrites en clair (barre du navigateur, manifeste, pages du proxy), égales aux tokens (`tests/unit/design-tokens.test.ts`).
- `src/app/layout.tsx` : Bricolage Grotesque et Inter (`next/font/google`).
- `src/components/ui/` : `button`, `card`, `input`, `label`, `typography` copiés de Kollex sans modification.
- `src/components/ecran-cse.tsx` : en-tête avec l'emplacement du nom du produit (`NomProduit`, `data-testid="nom-produit"`), nom du CSE et trait d'accent, contenu en panneau ; classes partagées reprises des composants de Kollex (`classeBouton` = bouton principal 52 px, `classeBoutonSecondaire`, `classeBoutonDiscret`, `classeChamp`, `classeTitre`, `classeSection`) ; `Message` en panneau, icône d'erreur.
- Écrans : `/connexion`, `/auth/confirmer`, `/bienvenue`, accueil (tuiles en panneaux, liseré d'accent au survol et au focus), encadré « pas accès », `/pronos`, 404 (`not-found.tsx`), pages du proxy (404 « CSE introuvable », 503), administration (thème clair, pastilles d'état sans couleur décorative, boutons destructifs en bordure rouge, jamais pleins).
- Hiérarchie des boutons (règle de Kollex, un seul bouton principal par écran) : « Utiliser une autre adresse » et « Me déconnecter » deviennent des boutons discrets ; « Administration » sur l'accueil devient secondaire. Libellés et rôles inchangés.
- `scripts/check-colors.mjs` (copié de Kollex) dans `npm run lint` et `npm run build`. Exceptions nommées : tokens, `theme-colors.ts`, `accent.ts`, l'affiche à imprimer (fond blanc, QR noir).
- Icône PWA : mêmes formes, couleurs alignées sur `--kl-bg` et `--kl-text`.
- Pas portés (aucun écran n'en a besoin) : `StatusChip` comme composant (son style est repris dans les pastilles d'état de l'admin), `ProgressBar`, `BadgeIcon`.
- Tests : `tests/unit/accent.test.ts` (4 096 couleurs et cas difficiles, deux thèmes), `tests/unit/design-tokens.test.ts`, `tests/e2e/09-contraste.spec.ts` (axe, contraste AA, tous les écrans, demo-a et demo-b, et pages du proxy), `tests/e2e/99-captures-da.spec.ts` (captures). **Aucune assertion des tests e2e existants n'a été modifiée.**

## 13. Résultats et captures

- Local : `npm run test:unit` (101 tests), `npm run lint` (dont le contrôle des couleurs), `npm run build` : verts.
- CI « avant » (commit b7811d7, test de captures seul) : verte. Captures : https://github.com/Helbeo/hub/actions/runs/47520393434/artifacts/15933336076
- CI « après » (commit d4108b7, la DA) : verte du premier coup. Lint, types, build ; pgTAP ; Playwright, dont le contraste AA (axe) sur tous les écrans de demo-a et demo-b et sur les pages du proxy. Tous les tests e2e existants passent sans modification. Captures : https://github.com/Helbeo/hub/actions/runs/47521006056/artifacts/15933711274
- Dans chaque artefact (`captures-ecrans.zip`) : dossier `da/mobile/` et `da/bureau/`, un fichier par écran et par CSE (`demo-a-connexion-adresse.png`, `demo-b-accueil-membre.png`…), plus `cse-introuvable.png` et `503.png`. Artefacts conservés 30 jours.
