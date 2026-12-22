# Tâches du projet

Même organisation que Kollex. Chaque tâche (1 à 2 h, autonome et testable) a deux documents :

- `demande-tN.md` : la demande (rédigée par Lucas) ;
- `plan-tN.md` : le plan proposé puis suivi (décisions, statut, tests, vérification manuelle).

Ces documents décrivent le projet **au moment de chaque tâche** : ils ne sont pas réécrits ensuite. Un chemin de fichier qui n'existe plus (déplacé ou renommé depuis) ou qui n'existe pas encore (prévu pour une tâche à venir) n'est donc pas une erreur. L'état actuel est décrit par le `README.md` à la racine du dépôt.

| Tâche | Sujet | Demande | Plan |
| --- | --- | --- | --- |
| T1 | Scaffold : projet vide aux standards de Kollex, schéma `platform`, CI | [demande](demande-t1.md) | [plan](plan-t1.md) |
| T2 | Organisations, membres, isolation entre CSE | [demande](demande-t2.md) | [plan](plan-t2.md) |
| T3 | Résolution du CSE : sous-domaine, `?cse=` en dev, 404 « CSE introuvable » | [demande](demande-t3.md) | [plan](plan-t3.md) |
| T4 | Connexion par lien magique et code, sur le sous-domaine du CSE | [demande](demande-t4.md) | [plan](plan-t4.md) |
| T5a | Invitations et adhésion à un CSE, côté base (journal, limitation des essais) | [demande](demande-t5a.md) | [plan](plan-t5a.md) |
| T5b | Parcours d'adhésion côté salarié : `/rejoindre`, création de compte par le serveur, `/bienvenue` | [demande](demande-t5b.md) | [plan](plan-t5b.md) |
| T5c | Administration des invitations : `/admin/invitations`, verrou des méthodes de connexion | [demande](demande-t5c.md) | [plan](plan-t5c.md) |
| T5d | Codes collectifs et affiche QR, `/admin/membres` et retrait d'un membre | [demande](demande-t5d.md) | [plan](plan-t5d.md) |
| T6a | Modules par CSE (catalogue, activation et suspension, garde, tuiles) et purges planifiées (pg_cron) | [demande](demande-t6a.md) | [plan](plan-t6a.md) |
| T6b | Mise en ligne de dev sur Vercel (hub.bressia.fr), rôle admin sur les invitations, script de démo, filtre `org_id` explicite | [demande](demande-t6b.md) | [plan](plan-t6b.md) |
| T6c | Config Auth de hub-dev par script (`auth:config:dev`) : modèle d'e-mail en français, adresses de retour | [demande](demande-t6c.md) | [plan](plan-t6c.md) |
| T6d | Aucun e-mail de connexion pour une adresse qui n'a rien à faire sur ce CSE (`platform.can_join`, même réponse et même délai) | [demande](demande-t6d.md) | [plan](plan-t6d.md) |
| T6e | Direction artistique de Kollex (« L'écrin ») dans le HUB : tokens, boutons, contrôle des couleurs écrites en dur | [demande](demande-t6e.md) | [plan](plan-t6e.md) |
| D1 | Accueil du HUB en thème clair « menthe » (cartes par application, couleur par brique) | [demande](demande-d1.md) | [plan](plan-d1.md) |
| Tuile Kollex | Tuile Kollex sur l'accueil (lien vers le Kollex du CSE, nouvel onglet) | demande dans le plan | [plan](plan-kollex-tuile.md) |
| P1 | PRONOS : schéma `pronos` (catalogue, concours, questions, pronostics), verrouillage côté serveur, isolation | [demande](demande-p1.md) | [plan](plan-p1.md) |
| P2 | PRONOS : moteur de calcul des points, classement en cache, recalcul en file (pg_cron) | [demande](demande-p2.md) | [plan](plan-p2.md) |
| P3 | PRONOS : fonctions admin du concours (création depuis le catalogue, barème, règlement, questions, résolution, exclusion) | [demande](demande-p3.md) | [plan](plan-p3.md) |
| P4a | PRONOS : écrans salarié (concours, à faire, saisie − / +, fenêtre « Je participe »), correctif de la file de recalcul | [demande](demande-p4a.md) | [plan](plan-p4a.md) |
| P4b | PRONOS : classement, pronos des autres une fois révélés (nominatifs), fiche et historique des points d'un participant | [demande](demande-p4b.md) | [plan](plan-p4b.md) |
| P5a | PRONOS : écrans admin du concours (liste, création depuis une compétition, réglages et barème, règlement, ouverture et fin) | [demande](demande-p5a.md) | [plan](plan-p5a.md) |
| P5b | PRONOS : questions de l'admin (libres, « Qui se qualifie ? », modification, annulation, nouveaux matchs), bonnes réponses, exclusion d'un participant | [demande](demande-p5b.md) | [plan](plan-p5b.md) |
| P6 | PRONOS : écran Éditeur des scores (super-admins) : résultat et statut des matchs du catalogue, affiche des phases finales, coup d'envoi (migration 15) | [demande](demande-p6.md) | [plan](plan-p6.md) |
| P7 | PRONOS : concours des CSE : matchs personnalisés, concours internes sur n'importe quel sujet, score d'un match saisi par l'admin pour son concours (migration 16) | [demande](demande-p7.md) | [plan](plan-p7.md) |
| P8 | PRONOS : mini-ligues gérées par l'admin du CSE (membres choisis, classement limité aux membres, remise à zéro des points ; migration 17) | [demande](demande-p8.md) | [plan](plan-p8.md) |
| P9 | PRONOS sur ordinateur (à l'instar de JARGO), sans migration | demande dans le plan | [plan](plan-p9.md) |
| J1 (écran) | JARGO : écran de jeu (grille, clavier) | demande dans [J1](demande-j1.md) | [plan](plan-j1-ecran.md) |
| J2 | JARGO : ordinateur, résumé du CSE, comparaison, badges (migration 18) | [demande](demande-j2.md) | [plan](plan-j2.md) |
| J3 | JARGO : badges, déblocage mis en avant et nouveau design (sans migration) | demande dans le plan | [plan](plan-j3-badges.md) |
| Événements | Événements du CSE : section de l'accueil, inscriptions, `/admin/evenements` (migration 20) | demande dans le plan | [plan](plan-evenements.md) |
| Annonce du CSE | Bandeau « Message du CSE » au-dessus de « Vos applications », `/admin/annonce` (migration 21) | demande dans le plan | [plan](plan-annonce.md) |
| Visite guidée | Visite guidée de l'administration à la première connexion d'un admin (migration 24) | demande dans le plan | [plan](plan-visite-admin.md) |
| Mes avantages | Rubrique `avantages` : avantages et bons plans du CSE, `/avantages` et `/admin/avantages` (migration 26) | demande dans le plan | [plan](plan-avantages.md) |
| Boîte à idées | Module `idees` : idées des salariés et soutiens, `/idees` (migration 27) | demande dans le plan | [plan](plan-idees.md) |
| E-mail d'invitation | E-mail de connexion envoyé dès la création d'une invitation nominative | demande dans le plan | [plan](plan-email-invitation.md) |
| Clients | Espace super-admin : créer un CSE ou une société (`admin.<domaine>` depuis Plateforme), lui ouvrir le HUB (premier admin), textes « entreprise » (migration 22) | demande dans le plan | [plan](plan-clients.md) |
| Plateforme | Espace super-admin au-dessus de tous les clients : `admin.<domaine>`, connexion réservée aux super-admins (migration 23) | demande dans le plan | [plan](plan-plateforme.md) |
| Suppression d'un client | Supprimer un client, ses données et les comptes de ses salariés, depuis `admin.<domaine>` (migration 25) | demande dans le plan | [plan](plan-suppression-client.md) |
| Briques d'un client | Modules modifiables après la création depuis `admin.<domaine>`, affichés ou masqués par l'admin du CSE dans `/admin/briques` (migration 43) | demande dans le plan | [plan](plan-briques.md) |
| Scores par client | PRONOS : les scores se saisissent chez l'admin de chaque client (`/pronos/admin/scores`) ; la console garde le calendrier commun, sans score (sans migration) | demande dans le plan | [plan](plan-scores-client.md) |
| Sondages | Sondages et votes : module `sondages` (vote secret, une ou plusieurs réponses, résultats après le vote ou à la clôture), `/sondages` et `/sondages/admin` (migration 28) | demande dans le plan | [plan](plan-sondages.md) |
| Petites annonces | Petites annonces : module `annonces` (mur du CSE, « Ma vitrine » à partager, import depuis un lien Leboncoin ou Vinted avec repli, réservée/vendue, modération), `/annonces` (migration 29) | demande dans le plan | [plan](plan-annonces.md) |
| Vos élus | Espace « Votre CSE » : rubrique `elus` (élus, commissions, contact, élections et listes de candidats), `/elus` et `/admin/elus` (migrations 31 et 32) | demande dans le plan | [plan](plan-elus.md) |
| Comptes rendus | Espace « Votre CSE » : rubrique `reunions` (bibliothèque des PV et comptes rendus, recherche, filtres, PDF privés), `/reunions` et `/admin/reunions` (migration 33) | demande dans le plan | [plan](plan-reunions.md) |
| Vos droits | Espace « Votre CSE » : rubrique `droits` (questions-réponses et documents par thème, recherche, PDF privés), `/droits` et `/admin/droits` (migration 34) | demande dans le plan | [plan](plan-droits.md) |
| K1 | KOLLEX : schéma du module dans le HUB (tables `kollex` / `kollex_private`, RLS, données de référence, buckets ; migration 36) — plan d'ensemble K0 à K9 dans la demande | [demande](demande-k1.md) | [plan](plan-k1.md) |
| K2 | KOLLEX : fonctions du jeu (4 lots : cœur du jeu, échanges et pioche, lectures, administration ; migrations 38 à 41) | demande dans le plan | [plan](plan-k2.md) |
| K4 | KOLLEX : écrans joueur sous `/kollex`, DA « Écrin clair » (3 lots : accueil et paquet, collection et classements, échanges et pioche) | demande dans le plan | [plan](plan-k4.md) |
| K5 | KOLLEX : écrans admin sous `/kollex/admin` (2 lots : tableau de bord, lancement, catalogue, réglages ; cadeaux, tickets d'or, badges, journal) | demande dans le plan | [plan](plan-k5.md) |
| K6 | KOLLEX : collection de base créée à l'activation (migration 44), tuile interne `/kollex` ; pont kollex.fr gardé jusqu'à K8 | demande dans le plan | [plan](plan-k6.md) |
| K7 | KOLLEX : recette (tests e2e de l'ouverture au doigt et du cloisonnement repris de Kollex, document de recette) | demande dans le plan | [plan](plan-k7.md) |
| J1 | JARGO : socle du module (mot du jour par CSE, parties, essais, solution cachée), page protégée | [demande](demande-j1.md) | [plan](plan-j1.md) |

Numéros de migration : 19 et 30 n'ont jamais été utilisés (trous voulus, sans conséquence : Supabase applique les migrations dans l'ordre de leur numéro complet). Ne pas les reprendre.

Besoins de PRONOS envers le socle : [besoins-socle-pronos.md](besoins-socle-pronos.md).
