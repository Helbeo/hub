# Demande — T5a : invitations et adhésion, côté base (04/12/2026)

> Demande de Lucas, enregistrée telle quelle.

Tâche 5a du HUB : invitations et adhésion, côté base uniquement. Lis CLAUDE.md, docs/phases/plan-t4.md, puis dans Helbeo/kollek (lecture seule) : migrations 000020 (join_org, get_org_public), 000025 et 000033 (invitations, codes), 000018-19 (service_role), et les tests pgTAP 25_invitations et 25_launch.

Modèle repris de Kollex : on rejoint un CSE par (1) code d'invitation à usage unique, (2) invitation nominative à son e-mail, ou (3) domaine e-mail présent dans organizations.email_domains, avec adresse vérifiée dans tous les cas.

Une migration :
1. platform.invitations : comme Kollex (email ou code, expires_at, used_at, used_by, revoked_at, created_by), FK composites vers memberships (id, org_id), RLS : lisible par les admins de son CSE uniquement, aucune écriture directe.
2. platform.join_org(p_display_name text, p_subdomain text, p_code text default null) → jsonb, security definer, search_path '', EXECUTE pour authenticated : mêmes contrôles et mêmes messages (vouvoiement) que Kollex, crée la membership (role member), marque l'invitation utilisée, idempotent si déjà membre de ce CSE, refus si membre d'un autre CSE. display_name validé par la contrainte existante ; s'il est vide, partie locale de l'e-mail.
3. platform.create_invitation(p_email text default null, p_expires_at timestamptz default null) et platform.revoke_invitation(p_id uuid) : admin de son CSE uniquement, code généré côté base comme Kollex.
4. platform_private.can_join(p_subdomain text, p_email text, p_code text default null) → boolean : même règle que join_org mais sans compte (domaine autorisé, invitation nominative valide ou code valide). EXECUTE pour service_role UNIQUEMENT (ni anon ni authenticated). C'est le premier usage de service_role : donne-lui le strict nécessaire (USAGE sur platform_private + EXECUTE sur cette fonction), pas les droits globaux de Kollex.
5. Advisors : join_org, create_invitation, revoke_invitation sont des RPC voulues dans platform. Ajoute-les à la liste nommée des exceptions 0028/0029 si l'advisor les signale, et mets à jour le test qui contrôle cette liste.

Tests pgTAP (25_invitations) : chaque voie d'adhésion fonctionne ; code expiré, révoqué, déjà utilisé, d'un autre CSE = refus ; adresse non vérifiée = refus ; membre d'un autre CSE = refus ; double appel = idempotent ; un membre (non admin) ne peut ni créer ni révoquer ni lire les invitations ; un admin de A ne voit ni ne révoque celles de B ; anon et authenticated ne peuvent pas appeler can_join ; service_role peut ; can_join et join_org sont d'accord sur tous les cas.

Pas de code applicatif dans cette tâche (ce sera 5b). Plan avant de coder. Fin : CI verte, db:push:dev, advisors, procédure de vérification.
