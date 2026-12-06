# JARGO J1 — Écran de jeu

Base (schéma `jargo`, mot du jour, vérification et couleurs côté serveur) : voir `plan-j1.md`, rédigé avec le socle du module.
Ce plan couvre seulement l'écran.

## Ce qui est fait
- `src/app/(modules)/jargo/` : `layout.tsx` (garde `exigerModule("jargo")`, `EcranCse` sans panneau), `page.tsx` (lit `jargo.get_today()`), `actions.ts` (`jouerMot` → `jargo.submit_guess`, commence par `getModuleSession("jargo")`).
- `src/components/jargo/jeu-jargo.tsx` : grille 6 × 5, clavier AZERTY à l'écran (Entrée, Effacer) et clavier physique (lettres accentuées acceptées : é = E), secousse et message si le mot est refusé, clavier coloré, écran de fin (mot révélé, « Copier mon résultat » : carrés sans le mot).
- `src/lib/jargo-regles.ts` : règles d'affichage testées seules (`tests/unit/jargo.test.ts`), lecture contrôlée de l'état renvoyé par la base (`lireEtat`), messages d'erreur (clés fixes de la base, sinon message neutre).
- Couleurs : tokens du module dans `src/styles/design-tokens.css` (`[data-module="jargo"]` : `--jg-bien` vert 5,05:1, `--jg-mal` ambre 8,17:1) ; « absente » = `--kl-line-strong`. Chaque case et chaque touche a un libellé pour les lecteurs d'écran (« T, bien placée »).
- Tuile de l'accueil : `MODULES_DISPONIBLES = ["pronos", "jargo"]`.

## Hypothèses (à valider par Lucas)
- 5 lettres, 6 essais, un mot par jour (jour de Paris), lettres sans accents.
- Le navigateur ne connaît jamais le mot avant la fin de la partie ; tout essai est vérifié par la base.
- Thème sombre (écrans des salariés), comme PRONOS.
- Partage : copie dans le presse-papiers, sans le mot.

## Règles, statistiques, bouton HUB (demande de Lucas du 06/12/2026)
- `src/components/jargo/modales-jargo.tsx` : fenêtres « Comment jouer ? » (exemples FRUIT / POCHE / SOEUR) et « Statistiques » (parties, % de victoires, série actuelle, meilleure série, répartition 1 à 6 essais + échecs). Élément `<dialog>` natif (Échap, clic à côté, bouton Fermer) ; le clavier physique ne joue pas tant qu'une fenêtre est ouverte.
- Ouverture automatique : les règles à la première visite (aucune partie jouée), les statistiques à la fin de la partie ; bouton « Voir mes statistiques » sur l'écran de fin.
- Statistiques calculées à partir des parties du joueur lues dans `jargo.games` (filtres explicites `org_id` du CSE de la session et `user_id` du joueur ; aucune migration). Calcul testé seul (`calculerStats`, `tests/unit/jargo.test.ts`) : série = victoires sur des jours qui se suivent ; une défaite ou un jour sans partie terminée la coupe ; la série actuelle tient jusqu'à la fin du jour suivant la dernière victoire.
- En-tête : « HUB » est un lien vers l'accueil du CSE (`/`, même sous-domaine), sur tous les écrans `EcranCse` et dans l'administration.

## Pas encore fait
- Test Playwright de bout en bout (nécessite JARGO actif sur un CSE de démo dans `supabase/seed.sql`).
- Classement du CSE.

## Vérification manuelle (sur hub-dev, après fusion du socle et de l'écran)
1. `npm run module:dev -- demo jargo on`, puis se connecter sur `demo.<domaine>`.
2. L'accueil affiche la tuile JARGO ; l'ouvrir.
3. Taper « tab » puis Entrée : message « Il faut un mot de 5 lettres. », la ligne tremble.
4. Taper un mot qui n'existe pas (« XYZZY ») : « Ce mot n'est pas dans le dictionnaire. », aucun essai compté.
5. Jouer un vrai mot : les cases se colorent (vert, ambre, gris), le clavier aussi.
6. Recharger la page : les essais sont toujours là.
7. Finir la partie (trouver ou 6 essais) : le mot s'affiche, « Copier mon résultat » copie les carrés sans le mot.
8. Recharger : la partie reste terminée, aucun nouvel essai possible.
9. Sur un CSE sans JARGO : `/jargo` affiche « introuvable ».
10. Icône « ? » : les règles s'affichent (FRUIT vert, POCHE ambre, SOEUR gris) ; Échap ou la croix ferment.
11. Icône graphique : les statistiques correspondent aux parties jouées ; à la fin d'une partie, elles s'ouvrent seules, avec la barre du jour en vert.
12. Clic sur « HUB » en haut à gauche : retour à l'accueil du CSE.
