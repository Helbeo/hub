# Besoins de PRONOS envers le socle du HUB

Briques dont PRONOS a besoin et qui relèvent du **socle** (`platform`), pas du schéma `pronos`. Elles seront traitées comme tâches du projet HUB ; **rien de cela n'est codé dans PRONOS**. Aucune ne bloque P2 (moteur de points).

Choix technique de Lucas (05/12/2026) : **pas d'Edge Functions** ; tâches planifiées par pg_cron et routes Next.js appelées par Vercel Cron.

Urgence : **haute** = bloque une étape PRONOS proche ; **moyenne** = nécessaire avant le lancement commercial ; **basse** = après le MVP.

| # | Besoin | Pour quelle étape de PRONOS | Urgence |
| --- | --- | --- | --- |
| 1 | **Rôles par module** (« animateur » PRONOS) : voir le détail ci-dessous | P3 (fonctions admin) : en attendant, admins du CSE seulement | moyenne |
| 2 | **Notifications in-app** : `platform.notifications` (org_id, user_id, module, type, contenu, lu le), écriture par fonction réservée aux modules, lecture par le destinataire | rappels avant clôture, résultats publiés, nouvelle question (P5) | moyenne |
| 3 | **Préférences de notification** communes à tous les modules : par type et par canal (in-app, e-mail), tout activé par défaut, désactivation type par type | P5 | moyenne |
| 4 | **E-mails applicatifs** (hors connexion) : envoi par le serveur (SMTP déjà configuré pour l'Auth), lien de désinscription, journal d'envoi | e-mail de rappel (P5) | moyenne |
| 5 | **Liens connectés depuis un e-mail** (ouvrir l'écran de saisie déjà connecté), compatibles avec la règle anti-Safe Links (ouvrir ne consomme rien) | e-mail de rappel (P5) | basse |
| 6 | **Tâches planifiées appelant une route Next.js** (Vercel Cron + secret partagé, garde côté route) : convention commune aux modules | import des matchs et scores depuis l'API sportive (P-API), envoi des rappels (P5) | moyenne |
| 7 | **Storage** : bucket public des assets communs (drapeaux libres de droits), bucket privé par `org_id` (visuels des lots), politiques par `org_id` | drapeaux (P4, sinon emoji/CSS), lots (P-lots) | basse |
| 8 | **Badges** : `platform.badges` et attribution par un module (fonction réservée) | badges PRONOS (après le MVP) | basse |
| 9 | **Effacement définitif des données d'un module** pour un CSE (décision ouverte depuis T6a) : la suspension ne supprime rien | fin d'abonnement PRONOS | moyenne |
| 10 | **Exposer un schéma de module** sur hub-dev et en prod (Data API → Exposed schemas) : procédure dans `docs/supabase-setup.md`, à généraliser à chaque module | mise en ligne de P1 (après fusion) | haute (manuel, 1 min) |

## Détail du besoin 1 : rôles par module

Constat (P1) : `platform.org_modules` n'a **pas** de rôles par module (T6a : « pas de rôles par module pour l'instant »). V1 de PRONOS : les admins du CSE gèrent PRONOS.

Ce dont PRONOS a besoin côté socle :

1. **Table** `platform.module_roles` (`org_id`, `module`, `user_id`, `role`, `granted_by`, `granted_at`), clé primaire `(org_id, module, user_id)`, clés composites vers `platform.org_modules (org_id, module)` et `platform.memberships (org_id, user_id)` (`on delete cascade` : un membre parti perd son rôle). Rôles autorisés déclarés par module (pour PRONOS : `animateur`).
2. **Aide RLS** `platform_private.has_module_role(p_module text, p_role text)` (security definer, `search_path = ''`, EXECUTE pour `authenticated`) : vrai si l'appelant a ce rôle dans son CSE **et** que le module est actif.
3. **Fonctions** `platform.grant_module_role` / `platform.revoke_module_role` réservées aux admins du CSE (et au serveur), journalisées dans `audit_log`.
4. **Écran** dans `/admin` du CSE : désigner ou retirer un animateur par module.
5. **pgTAP** : isolation entre CSE, rôle sans effet si le module est suspendu, liste fermée des fonctions.

Côté PRONOS, une fois la brique livrée : les fonctions admin (P3) accepteront `is_org_admin() or has_module_role('pronos', 'animateur')` (un seul endroit à changer : `pronos_private.admin_org()`, migration 11), et `60_pronos.test.sql` ajoutera le cas « animateur : aucun contenu de pronostic avant le coup d'envoi ».
