# Demande — T6b : mise en ligne de dev sur Vercel, sur hub.bressia.fr (04/12/2026)

> Demande de Lucas, enregistrée telle quelle, puis ses réponses au plan.

Tâche 6b du HUB : mise en ligne de dev sur Vercel, sur hub.bressia.fr. Lis CLAUDE.md, docs/phases/plan-t4.md à plan-t6a.md, et dans Helbeo/kollek (lecture seule) : docs/vercel-setup.md, vercel.json, scripts/seed-demo.mjs.

Contexte :
- Le HUB est servi sur hub.bressia.fr (et non sur bressia.fr). Les CSE sont sur <cse>.hub.bressia.fr. ROOT_DOMAIN=hub.bressia.fr.
- bressia.fr est un domaine provisoire, enregistré chez OVH. Ses serveurs DNS sont déjà passés chez Vercel (ns1/ns2.vercel-dns.com), DNSSEC désactivé. bressia.fr et www.bressia.fr ne servent pas le HUB (réservés à une future vitrine).
- hub-dev, données fictives uniquement, un seul utilisateur réel (moi, Lucas). Pas de page d'accès par code (contrairement à Kollex) : personne ne peut entrer sans invitation et il n'y a que des CSE de démo. Garde robots.txt fermé et noindex partout.

1. docs/vercel-setup.md (adapté de Kollex), étapes que je ferai à la main :
   - vérification de la propagation DNS de bressia.fr (commandes nslookup NS et DS depuis Windows, résultat attendu) ;
   - création du projet Vercel lié à Helbeo/hub, branche de production main, région Paris ;
   - ajout de bressia.fr dans Vercel (zone DNS gérée par Vercel), puis des domaines hub.bressia.fr et *.hub.bressia.fr sur le projet ; ce qu'il faut voir pour confirmer que les certificats sont émis ;
   - variables Production : NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, SUPABASE_ENV=dev, ROOT_DOMAIN=hub.bressia.fr, SUPABASE_SECRET_KEY (Sensitive), JOIN_ATTEMPT_SECRET (Sensitive, commande de génération fournie). Explique pourquoi le HUB, contrairement à Kollex, a besoin de la clé secrète côté serveur ;
   - ce que fait le build si une variable manque, et comment relancer un déploiement.

2. docs/supabase-setup.md, Auth de hub-dev : Site URL https://hub.bressia.fr, Redirect URLs https://*.hub.bressia.fr/** (en plus des adresses locales). Liste exacte de ce que je dois saisir.

3. Résolution du CSE avec un domaine racine à plusieurs niveaux :
   - vérifie que src/lib/tenant.ts gère ROOT_DOMAIN=hub.bressia.fr ;
   - tests unitaires : demo-a.hub.bressia.fr → demo-a ; hub.bressia.fr → aucun CSE ; x.demo-a.hub.bressia.fr → aucun CSE ; demo-a.bressia.fr → aucun CSE ; bressia.fr → aucun CSE ; avec et sans port ;
   - hub.bressia.fr seul garde le comportement actuel (404 « CSE introuvable »).

4. Script de démo hub-dev : npm run demo:dev -- --admin-email <mon e-mail>, sans que mon adresse soit écrite dans le dépôt. Il crée de façon idempotente :
   - CSE demo-a « CSE Démo A » et demo-b « CSE Démo B », avec branding (deux couleurs différentes) ;
   - PRONOS activé sur demo-a (réutilise la logique de module:dev) ;
   - une invitation nominative à mon adresse sur demo-a, avec le rôle admin à l'adhésion. Si le modèle actuel ne permet pas d'adhérer directement en admin, propose dans le plan la solution la plus simple et la plus sûre (par exemple une étape de promotion journalisée, réservée au serveur) avant de coder ;
   - quelques membres fictifs sur demo-b (sans possibilité de connexion), pour vérifier l'isolation à l'écran ;
   - moi en super-admin (platform_admins).
   Même garde-fou de cible que db:push:dev. Privilégie l'API SQL déjà utilisée par db:push:dev ; si la clé secrète est indispensable, dis-le dans le plan avant de coder. Tests unitaires de ses garde-fous et de son idempotence.

5. Vercel déploie sur main sans attendre la CI (constat Kollex du 30/11). Propose dans le plan la façon la plus simple d'empêcher la mise en ligne si la CI est rouge (Deployment Checks de Vercel ou équivalent), et dis-moi ce que ça coûte.

6. Notes dans plan-t6b.md :
   - le plan Hobby de Vercel interdit l'usage commercial : passage en Pro avant le premier CSE payant ;
   - le SMTP intégré de Supabase n'envoie qu'aux membres de l'équipe du projet Supabase : un SMTP dédié sera nécessaire avant tout autre utilisateur ;
   - bressia.fr est provisoire : liste de ce qu'il faudra changer le jour où le domaine définitif sera choisi (ROOT_DOMAIN, domaines Vercel, Site URL et Redirect URLs Supabase, autre ?).

Plan avant de coder. Fin : CI verte, liste exacte et ordonnée de ce que je dois faire dans OVH, Vercel et Supabase, puis la procédure de test de bout en bout sur https://demo-a.hub.bressia.fr depuis mon téléphone : connexion par code reçu par e-mail, accueil, tuile PRONOS, administration, affiche QR scannée avec le téléphone, et vérification que https://demo-b.hub.bressia.fr ne montre rien de demo-a.

## Réponses de Lucas au plan

1. Option A : rôle sur les invitations, appliqué par join_org. La fonction qui crée une invitation admin est réservée à service_role et journalisée ; un admin de CSE ne peut toujours créer que des invitations membre (teste-le). C'est la procédure d'ouverture d'un nouveau CSE client : documente-la dans docs/ouvrir-un-cse.md (création du CSE, domaines e-mail, modules, invitation du premier admin), même si elle passe par le script pour l'instant.

2. Option A : je me connecte d'abord par le vrai parcours, tu relances ensuite le script, qui me passe super-admin.

3. Option A : c'est toi qui lances le script. Je te donne mon adresse au moment de l'exécution ; elle ne doit être écrite dans aucun fichier ni aucun commit.

4. Port strict : oui.

5. Deployment Checks, avec le déploiement par la CI en repli : oui. Documente aussi, dans vercel-setup.md, le constat Kollex sur Hobby (commit dont l'auteur n'est pas le titulaire du compte) : comment le reconnaître et quoi faire.

Ajoute aussi à CLAUDE.md la règle « toute lecture applicative filtre explicitement sur l'org_id du CSE résolu, même si la RLS le ferait déjà ». Le test Playwright avec un compte admin + super-admin doit couvrir l'accueil, /admin/invitations, /admin/membres et /pronos.

Lance.
