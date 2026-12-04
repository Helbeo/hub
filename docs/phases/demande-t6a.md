# Demande — T6a : modules par CSE et purges planifiées (04/12/2026)

> Demande de Lucas, enregistrée telle quelle, puis ses réponses au plan.

Tâche 6a du HUB : modules par CSE et purges planifiées. Lis CLAUDE.md et docs/phases/plan-t5a.md à plan-t5d.md.

1. Migration :
   - platform.modules : catalogue (code text PK : 'pronos', 'kollex' ; name ; created_at). Lecture pour authenticated, écriture par migration seulement. Insère pronos et kollex.
   - platform.org_modules (org_id, module → modules.code, enabled_at, settings jsonb objet default '{}', PK (org_id, module)). RLS : lecture par les membres de leur CSE, aucune écriture directe.
   - platform_private.module_enabled(p_module text) → boolean, pour le CSE de l'appelant : fonction d'aide pour les politiques RLS des futurs schémas de module (pronos, kollek). EXECUTE authenticated.
   - platform.set_org_module(p_subdomain text, p_module text, p_enabled boolean) : service_role UNIQUEMENT (l'activation d'un module est un acte commercial, pas une action d'admin CSE). Journalisée dans audit_log. Ajoute-la à la liste fermée des fonctions réservées à service_role.
   - Pas de rôles par module pour l'instant : note dans plan-t6a.md que ce sera fait avec PRONOS si besoin.

2. Purges pg_cron (jobs préfixés platform_*, horaires de nuit, heure de Paris) :
   - platform_purge_join_attempts : lignes de plus de 24 h ;
   - platform_purge_unused_accounts : comptes créés par le serveur, sans adhésion, jamais connectés, de plus de 7 jours (vérifie que le rôle qui exécute le job a bien le droit de supprimer dans auth.users sur Supabase ; sinon, propose une alternative avant de coder) ;
   - platform_purge_audit_log : lignes de plus de 12 mois.
   Chaque purge est une fonction de platform_private testée en pgTAP (simulation de dates), le job ne fait que l'appeler.

3. Application :
   - garde de module centralisée : requireModule('pronos') sur le même modèle que la garde /admin de T5c (layout + chaque page et action), page « introuvable » si le module n'est pas activé pour le CSE ou si la session n'est pas « ok » ;
   - test qui vérifie qu'aucune page ni action sous src/app/(modules)/<module>/ n'oublie la garde ;
   - page provisoire /pronos : « PRONOS — bientôt disponible », derrière la garde ;
   - accueil : tuiles des modules activés pour le CSE (aucune tuile si aucun module).

4. Seed local : pronos activé sur demo-a seulement.

5. Tests :
   - pgTAP : isolation de org_modules ; set_org_module réservé à service_role ; module_enabled correct par CSE ; les 3 purges ;
   - Playwright : membre de demo-a voit la tuile et la page /pronos ; membre de demo-b n'a ni tuile ni page (introuvable, sans contenu du module) ; visiteur non connecté = introuvable ; capture 12-accueil-modules.

Plan avant de coder. Fin : CI verte, db:push:dev, advisors, vérification que les jobs pg_cron existent sur hub-dev, procédure de vérification.

## Réponses de Lucas au plan

Réponses :

1. Option A, avec la marque dans app_metadata (jamais user_metadata, modifiable par l'utilisateur lui-même). Exemple : app_metadata.created_by = 'hub_join'. Test pgTAP : un compte marqué est purgé, un compte non marqué ne l'est jamais, un super-admin non plus.

2. Commande npm run module:dev <sous-domaine> <module> on|off, avec le même garde-fou de cible que db:push:dev. Le script de démo de T6b la réutilisera.

3. Option B : suspension. Ajoute disabled_at timestamptz null à org_modules. set_org_module(off) remplit disabled_at et garde la ligne et les réglages ; set_org_module(on) le remet à null. module_enabled et les tuiles ne tiennent compte que des modules sans disabled_at. Le journal enregistre l'activation, la suspension et la réactivation. L'effacement définitif des données d'un module sera une action séparée, plus tard : note-le comme décision ouverte dans plan-t6a.md.

Lance.
