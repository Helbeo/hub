# Demande — T6e : appliquer la direction artistique de Kollex au HUB (05/12/2026)

> Demande de Lucas, enregistrée telle quelle.

T6e — Appliquer la direction artistique de Kollex au HUB.

Règle absolue : Helbeo/kollek en LECTURE SEULE. On copie et on adapte, on ne modifie rien côté Kollex.

1. Inventaire (sans code) : lis dans Kollex les variables de thème Tailwind 4 (globals.css / @theme), polices, palette, rayons, ombres, espacements, composants shadcn/base-ui personnalisés, animations motion, icônes, mode sombre éventuel. Classe chaque élément en :
   - SOCLE : générique, à porter dans le HUB ;
   - KOLLEX : propre à l'univers TCG (cartes, raretés, effets de jeu, logo, illustrations), à laisser pour le futur module.
2. docs/phases/demande-t6e.md puis plan-t6e.md, plan à valider avant le code. Le plan doit couvrir :
   - mêmes noms de variables CSS que Kollex quand c'est possible (pour que la migration de Kollex soit sans retouche visuelle) ;
   - la couleur du CSE (organizations.branding) reste la couleur d'accent, injectée en variable CSS côté serveur ; contraste lisible quelle que soit la couleur choisie (texte sur bouton calculé, pas codé en dur) ;
   - écrans concernés : /connexion, /auth/confirmer, /bienvenue, accueil (tuiles des modules), encadré « Ce compte n'a pas accès à ce CSE », pages 404 et 503 ;
   - aucune modification fonctionnelle : les tests e2e existants doivent passer sans changer leurs assertions (sauf sélecteurs purement visuels, à justifier) ;
   - pas de logo ni de nom de produit définitif (nom du HUB non choisi) : emplacement prévu, texte neutre ;
   - accessibilité : focus visible, contrastes AA.
3. Après le code : captures Playwright avant/après de chaque écran, sur demo-a ET demo-b (couleurs différentes), en mobile et desktop, publiées comme artefacts de la CI. Donne-moi le lien.
