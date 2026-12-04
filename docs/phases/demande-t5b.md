# Demande — T5b : parcours d'adhésion côté salarié (04/12/2026)

> Demande de Lucas, enregistrée telle quelle.

Tâche 5b du HUB : parcours d'adhésion côté salarié. Lis CLAUDE.md, docs/phases/plan-t4.md et plan-t5a.md.

Pour les prochains commits : laisse une ligne vide entre le titre et les lignes d'attribution.

1. Client serveur service_role : src/lib/supabase/admin.ts, avec import "server-only", qui lit SUPABASE_SECRET_KEY (jamais NEXT_PUBLIC_). Il n'est utilisé que pour can_join et record_join_attempt. check-client-bundle doit échouer si ce module ou la clé arrive côté navigateur : prouve-le en le cassant volontairement une fois.

2. Lien d'invitation : /rejoindre?code=XXXX-XXXX. Le format est validé, puis le code est placé dans un cookie httpOnly de 30 minutes, propre au sous-domaine, et on redirige vers /connexion. Le code n'apparaît jamais dans l'adresse de retour de l'e-mail (décision T4).

3. /connexion, étape 1, logique serveur :
   a. empreinte de l'IP = HMAC-SHA256(IP, JOIN_ATTEMPT_SECRET), où l'IP vient de x-forwarded-for ou x-real-ip ; record_join_attempt ; au-delà de 20 essais par heure pour une même IP et un même sous-domaine, aucun e-mail n'est envoyé ;
   b. can_join(sous-domaine, e-mail, code du cookie) : si oui, signInWithOtp avec shouldCreateUser: true ; sinon, shouldCreateUser: false (seuls les comptes existants reçoivent un e-mail) ;
   c. dans tous les cas, le même message, et un temps de réponse comparable (pas de raccourci visible).
   Ajoute JOIN_ATTEMPT_SECRET à .env.example et à la CI (valeur de test).

4. Après la vérification de l'e-mail, si le compte n'a pas de CSE : page /bienvenue (au lieu de la déconnexion de T4). Elle propose le nom affiché (prérempli avec la règle de join_org, modifiable) et le bouton « Rejoindre <CSE> » appelle join_org(nom, sous-domaine, code du cookie), puis efface le cookie.
   - Succès : accueil.
   - invalid_code ou refus : message de join_org, puis déconnexion locale.
   - Le cas wrong-org reste inchangé.

5. Accueil : si le rôle est admin, ajouter un lien « Administration » (la page elle-même viendra en 5c).

6. Seed local : demo-a avec email_domains = ['demo-a.test'], plus une invitation nominative et un code valide sur demo-b.

7. Tests :
   - unitaires : empreinte IP, validation du code, décision shouldCreateUser ;
   - Playwright (Mailpit) :
     - adhésion par domaine (nouvelle adresse @demo-a.test → e-mail → /bienvenue → membre) ;
     - adhésion par code (lien /rejoindre → connexion → bienvenue → membre de demo-b) ;
     - adhésion par invitation nominative ;
     - adresse non autorisée → même message et aucun e-mail dans Mailpit ;
     - 21e essai depuis la même IP → aucun e-mail ;
     - nom affiché personnalisé, bien enregistré ;
     - captures 06-bienvenue et 07-adhesion-refusee ajoutées à l'artefact.

Pas d'envoi automatique d'e-mail d'invitation : le SMTP n'est pas décidé, l'admin transmettra le lien lui-même (5c). Plan avant de coder. Fin : CI verte, advisors, procédure de vérification. Pas de migration attendue ; s'il en faut une, explique pourquoi.

## Réponses de Lucas au plan

> 1. Option B, le serveur crée le compte. Deux ajouts :
>    - Si la création échoue parce que l'adresse existe déjà, on continue normalement avec l'envoi : aucun comportement ni délai différent.
>    - Note pour T6, dans plan-t5b.md : purge pg_cron des comptes non confirmés, sans adhésion, de plus de 7 jours.
>    Liste dans docs/supabase-setup.md le réglage du modèle « Confirm signup » de hub-dev (copie exacte du modèle local).
>
> 2. Migration : oui. Mets aussi à jour la règle dans CLAUDE.md :
>    « platform_private = fonctions jamais appelées par l'API (aide RLS, fonctions internes) et tables internes ;
>    platform = toute fonction appelée par l'API, y compris celles réservées à service_role. »
>    Ajoute un test qui fixe la liste fermée des fonctions de platform exécutables par service_role seul (can_join, record_join_attempt).
>    join_attempts reste dans platform_private.
>
> 3. Nom invalide : on reste sur /bienvenue avec le message, sans déconnexion. Oui.
>
> 4. JOIN_ATTEMPT_SECRET absent : aucun e-mail envoyé, plus un message dans le journal du serveur. Oui.
>    En plus : contrôle au build, comme SITE_ACCESS_SECRET dans Kollex. En production Vercel, le build échoue si JOIN_ATTEMPT_SECRET ou SUPABASE_SECRET_KEY manque, ou si JOIN_ATTEMPT_SECRET fait moins de 32 caractères. Teste-le.
>
> Lance.
