# Plan — K2 : fonctions du jeu Kollex dans le HUB

Statut : **les 4 lots sont écrits (14/12/2026) : K2a (migration 38, tests 91, PR 45), K2b (migration 39, tests 92, PR 46), K2c (migration 40, tests 93, PR 47), K2d (migration 41, tests 94, PR 48). Migrations renumérotées après la PR 44 (K1 passée en 36)**. Rien sur hub-dev avant fusion.

Demande : suite de [K1](demande-k1.md) (« go » de Lucas du 14/12/2026 après la fusion de K1). Plan d'ensemble : https://claude.ai/artifact/9t2N545tsaWBhJt5YHgVd8

## 1. Principe

Les 100 fonctions SQL de Kollex (kollek-dev, schéma `public`) sont reprises dans `kollex` (appelées par l'API) et `kollex_private` (internes), sur le socle du HUB :

- **Qui appelle** : `platform_private.current_org_id()`, `is_org_admin()`, `is_platform_admin()` et `module_enabled('kollex')` remplacent les fonctions Kollex. Une seule garde, `kollex_private.me()` : membre d'un CSE où Kollex est actif, sinon « Module indisponible. » (comme JARGO). Plus de `_me_player` : **l'admin joue** (décision du 13/12).
- **Heure** : `kollex_private.now()` reprend `app_now()` (heure figée possible en test, connexion `postgres` seulement) ; `paris_today()`, `paris_week_start()`, `next_paris_midnight()` idem.
- **Réglages** : `kollex_private.config_num(clé)` lit `kollex_private.game_config` ; les écrans liront les valeurs utiles par `kollex.get_settings()` (jamais `gold_ticket_rate`).
- **Journal** : `platform_private.audit(org, 'kollex.<action>', détails)`.
- Toutes les fonctions : `security definer`, `search_path = ''`, noms qualifiés. Liste fermée des fonctions exécutables par `authenticated`, contrôlée par les tests ; rien pour `anon` ni `service_role`.
- Les **tests pgTAP de Kollex** (28 fichiers, 3 300 lignes) sont portés sur le jeu d'essai du HUB : ce sont eux qui garantissent qu'aucune règle du jeu ne change.

## 2. Découpage (une PR par lot, relue par Lucas)

| Lot | Contenu | Tests Kollex portés |
|---|---|---|
| **K2a** Cœur du jeu | heure, réglages, `me()`, connexion du jour (`record_login`, série), quêtes, jeton du jour, échange de 7 jetons, tirage (raretés, god pack, rattrapage caché, ticket d'or), `open_pack`, `get_today`, `get_pack`, arrivée d'une carte (premières acquisitions, rareté complétée), évaluation des badges automatiques, `get_settings` | 20_packs, 21_today_pack, 23_tokens_rule, 50_tokens_badges, 37_classements_bonus (partie bonus), 90_rates_simulation |
| **K2b** Échanges et pioche miracle | `create_trade`, `respond_trade`, `cancel_trade`, `get_trades`, `get_trade_options`, `get_trade_status`, `get_locked_cards`, limites (1 offre/jour, 1 Épique/semaine, Légendaires), `expire_trades` + tâche `kollex_expire_trades` ; `miracle_offer`, `miracle_pick` | 30_trades, 27_trades_read, 40_miracle |
| **K2c** Lectures et vie du joueur | `get_collection`, `get_leaderboard`, `get_monthly_leaderboard`, `get_presence`, `get_cse_activity`, notifications (`mark_notifications_read`), badges vus, `secret_badges_remaining`, `submit_feedback` | 22_collection, 24_badge_seen, 26_notifications_settings, 35_feedback, 37 (classements), 40_cse_activity |
| **K2d** Administration | `launch_game`, réglage des échanges, exclusions, cadeaux (`give_card`, `grant_pack`, `get_admin_gifts`), tickets d'or (création, prolongation, remise, fin + tâche `kollex_close_gold_tickets`), badges du CSE, raretés (super-admin) | 25_launch, 28_admin_gifts, 29_gold_ticket, 30_admin_badges, 60_admin |

## 3. Fonctions de Kollex non reprises (remplacées par le socle)

`join_org`, `get_org_public`, `current_org_id`, `is_org_admin`, `is_platform_admin`, invitations (`create_invitation`, `create_invitations_bulk`, `preview_invitations`, `revoke_invitation`, `_classify_invitation_rows`, `_new_invitation_code`), `remove_member`, `set_member_role`, `get_members`, `update_org_settings` (sauf « échanges ouverts » → `kollex.org_state`, K2d), `_audit`, `_me_admin`, `_me_player`, `_me_player_read`, `rls_auto_enable`. Tests non portés : 01_schema, 10_isolation, 33_security, 34_isolation_phase3 (remplacés par 90_kollex_schema et un test d'isolation des fonctions), 11_admin_not_player (règle supprimée), 25_invitations, 31_import_removal, 70_auth_join (socle), 32_audit_log (adapté au journal du HUB dans chaque lot).

**Départ d'un salarié** : Kollex annulait ses échanges en cours (`_cancel_pending_trades`) avant suppression. Dans le HUB, la cascade (K1) supprime ses exemplaires ; les échanges en cours où il est partie perdent un exemplaire et doivent être clos : déclencheur sur `kollex.trades` (K2b), sans toucher au socle.

## 4. Impact

- Isolation : chaque fonction lit le CSE par `current_org_id()` et vérifie que toute ligne visée (exemplaire, paquet, échange, lot, badge, membre) est de ce CSE ; testé dans les deux sens.
- Aucun effet sur kollex.fr ni kollek-dev. Aucun écran : K4/K5.
- Migrations 38 (K2a), 39 (K2b), 40 (K2c), 41 (K2d) ; tests `91_kollex_jeu`, `92_kollex_echanges`, `93_kollex_lectures`, `94_kollex_admin`.

## 5. Questions (Lucas)

Aucune : les règles du jeu sont reprises telles quelles (cahier des charges v0.6). K2d applique le plan d'ensemble : l'admin joue, il peut s'offrir carte, paquet ou badge (journalisé, sans blocage) et reçoit les envois « tout le CSE ». Images des tickets d'or : lecture limitée aux admins et au gagnant, comme dans Kollex (K1 l'ouvrait à tout le CSE).
