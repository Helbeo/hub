# Demande — T4 : connexion par lien magique (03/12/2026)

> Demande de Lucas, enregistrée telle quelle.

Tâche 4 du HUB : connexion par lien magique. Lis CLAUDE.md, puis dans Helbeo/kollek (lecture seule) : src/app/login/, src/app/auth/callback/route.ts, src/lib/session.ts, src/lib/supabase/, src/proxy.ts (partie session), les tests e2e de connexion et la config auth de supabase/config.toml.

Décisions prises (à reporter dans CLAUDE.md, section Architecture, en remplaçant "cookies de session sur le domaine racine") :
- Connexion sur le sous-domaine du CSE : <cse>.<domaine>/connexion, page unique de la plateforme, aux couleurs du CSE (get_org_public). Aucun module n'a sa page de connexion. Domaine racine : toujours 404.
- Cookie de session limité au sous-domaine (host-only, comme Kollex), httpOnly, secure hors local, sameSite lax.
- Résistance aux filtres anti-phishing (Safe Links, etc.) : l'ouverture du lien ne consomme rien. Le lien de l'e-mail pointe vers /auth/confirmer?token_hash=…&type=email qui affiche un bouton "Me connecter" ; c'est le clic (Server Action, POST) qui appelle verifyOtp. L'e-mail contient aussi le code à 6 chiffres, saisissable sur /connexion. Pas de flux PKCE (échoue si le mail est ouvert sur un autre appareil).
- shouldCreateUser: false. Réponse identique que le compte existe ou non ("Si un compte existe pour cette adresse, un e-mail vient d'être envoyé") : aucune énumération des comptes.
- Après connexion : si le compte n'est pas membre du CSE de l'URL → page "Ton compte appartient au CSE X" avec lien vers son sous-domaine, et déconnexion sur ce sous-domaine (reprends le cas wrong-org de session.ts). Compte sans CSE → message neutre, déconnexion.

À faire :
1. Proxy : ajoute le rafraîchissement de session @supabase/ssr (après la résolution du CSE, sans casser le 404/503).
2. src/lib/session.ts adapté : getSession() → anonymous | no-org | wrong-org | ok (avec membership et org), lecture via platform.memberships.
3. Pages /connexion (e-mail puis code), /auth/confirmer (bouton), action de déconnexion, page d'accueil qui affiche "Connecté : display_name (rôle)" ou le lien de connexion.
4. config.toml : modèle d'e-mail local (lien token_hash vers /auth/confirmer + code {{ .Token }}), en français, sobre ; URLs de redirection http://*.localhost:3000 et :3100.
5. Seed local : 1 membre et 1 admin par CSE de démo (memberships comprises).
6. Tests : unitaires sur la logique de session ; pgTAP inchangés sauf ajouts du seed ; Playwright avec Mailpit (inclus dans Supabase local) : connexion par lien + bouton, connexion par code, ouverture du lien sans clic = toujours déconnecté et lien toujours valide, adresse inconnue = même message, membre de demo-a qui se connecte sur demo-b = page wrong-org, déconnexion.
7. docs/supabase-setup.md, section "Réglages manuels du tableau de bord" → Auth de hub-dev : Site URL, Redirect URLs, modèle d'e-mail (copie exacte de celui de config.toml), désactivation des inscriptions publiques, durée de validité du code. Je les ferai à la main ; donne-moi la liste exacte.

Montre-moi le plan avant de coder. Fin : CI verte, advisors, procédure de vérification.

## Réponses de Lucas au plan

> Plan validé, avec 3 ajouts :
>
> A. Test Playwright supplémentaire : demande du lien dans un contexte navigateur, ouverture du lien et clic dans un AUTRE contexte (cookies vides) → connecté. C'est la preuve que le flux sans PKCE fonctionne depuis un autre appareil. Idem pour le code.
> B. Modèle d'e-mail : l'adresse de retour (RedirectTo) ne doit jamais contenir de paramètre, pour que "{{ .RedirectTo }}?token_hash=…" reste valide. Ajoute un test unitaire qui le garantit et note dans plan-t4.md que T5 (invitations) devra passer le code d'invitation autrement (cookie httpOnly court, comme l'e-mail de l'étape 2).
> C. Je ne peux pas lancer la base locale : configure la CI pour publier en artefact les captures d'écran Playwright des écrans clés (connexion étape 1 et 2, /auth/confirmer, accueil connecté, page "autre CSE"), même quand les tests passent. Dis-moi où les télécharger.
>
> Réponses :
> 1. Durée de validité : 15 minutes, oui.
> 2. Vouvoiement partout, comme Kollex ("Votre compte appartient au CSE X").
> 3. Vérification en local/CI seulement pour T4. Le script de démo pour hub-dev (CSE et comptes de test, avec les droits service_role nécessaires) sera fait en T6, avec le déploiement Vercel. Note-le dans plan-t4.md.
> 4. SMTP : oui, décision ouverte (déjà notée dans les instructions du projet). Le SMTP intégré suffit pour mes essais sur hub-dev.
>
> Lance.
