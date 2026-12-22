# Plan K5 : écrans admin de Kollex dans le HUB

Statut : **K5a en relecture (22/12/2026), K5b en relecture (22/12/2026)**. Rien sur hub-dev avant fusion.

Demande : « Lance » de Lucas du 22/12/2026 (étape K5 du plan d'ensemble https://claude.ai/artifact/9t2N545tsaWBhJt5YHgVd8). Décision du 13/12 : pas d'admin propre à Kollex, l'admin du CSE gère (et joue).

## 1. Principe

- Écrans de gestion du jeu sous `/kollex/admin`, comme `/sondages/admin` et `/pronos/admin` : garde du module (`exigerModule("kollex")`) puis rôle admin du CSE (`exigerAdminKollex`), sinon « introuvable ». Cadre de l'administration du HUB (`CadreAdmin`) ; les éléments du jeu (cartes, raretés) gardent les tokens de Kollex (`data-module="kollex"`).
- Les écrans joueur passent dans le groupe `kollex/(joueur)` (leur cadre de jeu), la gestion dans `kollex/admin` ; `kollex/layout.tsx` ne fait plus que la garde du module.
- Écritures : fonctions K2d (`launch_game`, `update_settings`, `set_card_exclusion`, `give_card`, `grant_pack`, tickets d'or, badges), qui vérifient rôle, CSE, module, et journalisent (actions `kollex_*` du journal du HUB). Aucune migration en K5a.
- Lectures directes filtrées sur le CSE de la session ; exceptions nommées : catalogue commun (cartes publiées sans `org_id`) et minimum par rareté (`rarities`).
- Lien « Kollex » dans le menu de l'administration du HUB quand le module est actif.
- Membres et invitations : ceux du HUB (`/admin/membres`, `/admin/invitations`), pas d'écran Kollex.

## 2. Découpage

| Lot | Écrans |
|---|---|
| **K5a** | tableau de bord (état, raccourcis), lancement (vérifications, lancement définitif), catalogue (exclusions, minimum par rareté), réglages (échanges ouverts ou non) |
| **K5b** | cadeaux (offrir une carte ou un paquet bonus, à un membre ou à tout le CSE), tickets d'or (créer, détail, remis, prolonger, images privées), badges du CSE (créer, activer, attribuer), journal du jeu, « Signaler », notifications d'admin (lot réclamé, lot terminé : lien vers le lot) |

## 3. Écarts et notes

- **Collection de base** : aucune fonction ne la crée encore ; le lancement le signale (« créée à l'activation du module »). Création à l'activation du module : K6. Sur hub-dev, celle de demo-a a été créée à la main le 22/12 pour lancer le jeu (donnée, pas de schéma).
- **« Signaler »** (retours des admins vers la plateforme, `submit_feedback`) : écran repris en K5b. **Personne ne lit encore ces messages dans le HUB** (Kollex les montrait à son super-admin) : écran à ajouter à la console `admin.<domaine>`, à décider (K6 ou plus tard).
- **Image du ticket d'or** : envoyée par le formulaire au serveur, qui la contrôle (contenu PNG, JPEG ou WebP) et la dépose dans le dossier du CSE (le navigateur n'a pas la session : cookie httpOnly). 3 Mo au plus (limite des Server Actions, 4 Mo) au lieu de 5 Mo dans Kollex. Retirée si la base refuse le lot.
- **Journal du jeu** : actions `kollex_*` du journal du HUB seulement (`platform.audit_log`). Le HUB n'a pas encore d'écran de journal pour ses autres actions (membres, invitations).
- **Notifications d'admin** : dans la même liste que les notifications de joueur (l'admin joue), avec un lien vers le lot.

## 4. Tests

- Playwright `29-kollex-admin-cadeaux.spec.ts` (K5b) : paquet et carte offerts, ticket d'or avec image, badge créé et attribué, journal (actions du jeu seulement, filtre), signaler ; refus pour un membre, un visiteur et l'admin d'un CSE sans Kollex.
- Playwright `28-kollex-admin.spec.ts` : tableau de bord depuis l'administration du HUB, lancement (déjà fait), catalogue, échanges fermés puis rouverts ; refus pour un membre, un visiteur et l'admin d'un CSE sans Kollex.
- Règles (minimum par rareté, lancement, annulation des offres) : pgTAP K2d.
