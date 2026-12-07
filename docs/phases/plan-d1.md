# Plan — D1 : accueil du HUB en thème clair « menthe »

## Choix de la variante
Trois maquettes : (1) barre latérale + grille de cartes, (2) barre du haut + bandeau +
favoris + « toutes vos applications » + encart Nouveautés, (3) classement par catégorie.

Retenu : **la grille de cartes de la maquette 1, avec la barre du haut de la maquette 2 et
son bandeau menthe**.
- Principe 1 (un clic) : chaque application est une grande carte entièrement cliquable,
  visible sans menu ni recherche. Avec 1 à 3 applications par CSE, la recherche, les favoris
  et les catégories ajouteraient des étapes sans rien faire gagner ; ils deviendront utiles
  vers 8 applications ou plus (évolution possible, sans base : favoris dans le navigateur).
- La barre latérale annonce des pages qui n'existent pas (Favoris, Récents, Paramètres,
  Aide) et se replie de toute façon sur téléphone, où sont la plupart des salariés.
- Principe 3 (Hub neutre) : le HUB n'a qu'un cadre discret (marque menthe, fond clair,
  décor du bandeau). Le titre de la page est le nom du CSE, souligné à sa couleur.

## Charte commune / identité par application (principe 2)
- Gabarit commun : carte blanche arrondie (20 px), icône carrée en dégradé, nom, phrase,
  flèche (diagonale = site externe, nouvel onglet).
- Une couleur par application, tokens `--mod-*` : Kollex = or (celui de sa DA « L'écrin »),
  PRONOS = bleu, Jargo = violet. La menthe est réservée au HUB.
- Fichier : `src/components/accueil/charte-applications.tsx` ; une application qui a une
  tuile sans charte fait échouer `tests/unit/modules.test.ts`.

## Couleurs
- Tokens `--hub-*` dans `src/styles/design-tokens.css`, hors de la partie SOCLE reprise de
  Kollex (aucun token `--kl-*` modifié : migration de Kollex inchangée).
- La couleur du CSE reste l'accent (bouton « Se connecter », focus, trait sous le nom),
  calculée pour le thème clair (`accentCse(…, "clair")`).
- Contrastes testés (`tests/unit/design-tokens.test.ts`) : textes ≥ 4,5:1 sur les fonds de
  l'accueil, pictogrammes ≥ 3:1 sur les deux tons de leur icône.

## Périmètre
Accueil seulement (`/`) : membre, visiteur, compte d'un autre CSE. Les autres écrans
(connexion, bienvenue, modules) gardent le thème sombre ; à décider : les passer aussi en clair.
Aucun changement de base ni de règle d'accès ; tuiles toujours calculées par
`tuilesModules` (inchangé).

## Tests
- e2e 07 et 08 : le texte des tuiles contient maintenant la phrase de l'application ; les
  noms sont vérifiés sur `nom-module` (sélecteur purement visuel). Nom accessible des liens
  inchangé (« Kollex (nouvel onglet) », « PRONOS »).
- « Connecté : <nom> (<rôle>) » reste le texte lu (préfixe et parenthèses masqués à l'écran).

## Procédure de test manuelle (Lucas)
1. `npm run dev`, ouvrir http://demo-a.localhost:3000 : fond clair, « CSE Démo A » souligné
   en bleu, bouton « Se connecter ».
2. Se connecter avec membre@demo-a.test : cartes Kollex (or, flèche en diagonale) puis
   PRONOS (bleu). Un clic sur Kollex ouvre https://demo-a.kollex.fr dans un nouvel onglet ;
   un clic sur PRONOS ouvre /pronos.
3. Sur demo-b (aucun module) : message « Aucune application n'est encore ouverte… ».
4. Avec admin@demo-a.test : lien « Administration » en haut à droite.
5. Sur téléphone (ou fenêtre étroite) : cartes l'une sous l'autre, icônes seules dans la
   barre du haut.
