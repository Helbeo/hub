# Plan — T6b : mise en ligne de dev sur Vercel, sur hub.bressia.fr

> Réponse à `docs/phases/demande-t6b.md`. Plan validé par Lucas le 04/12/2026 (réponses enregistrées dans la demande).

## Statut : code terminé ; mise en place OVH, Vercel, Supabase par Lucas, puis test sur téléphone

## Décisions (réponses de Lucas)

1. **Rôle sur les invitations (option A)** : colonne `role` (`member` par défaut ; `admin` seulement pour une invitation nominative à usage unique, contrainte `invitations_admin_check`). `join_org` applique le rôle (journal `join_as_admin`). `platform.invite_admin(sous-domaine, adresse, expiration)` est réservée à `service_role` et journalisée (`invite_admin`). `create_invitation` (admins de CSE) n'a pas de paramètre de rôle : invitations membre seulement, testé. Procédure d'ouverture d'un CSE : `docs/ouvrir-un-cse.md`.
2. **Super-admin (option A)** : le script le donne dès que le compte existe ; Lucas se connecte d'abord par le vrai parcours, puis le script est relancé.
3. **Qui lance le script (option A)** : Claude, avec l'adresse donnée par Lucas au moment de l'exécution. Elle n'est écrite dans aucun fichier ni aucun commit (`tests/unit/demo-dev.test.ts` refuse toute adresse réelle dans le dépôt).
4. **Ports** : règle stricte gardée (`demo-a.hub.bressia.fr:443` → aucun CSE).
5. **Mise en ligne** : Deployment Checks de Vercel ; déploiement par la CI en repli. Constat Kollex sur Hobby (auteur des commits) documenté dans `docs/vercel-setup.md`, section 7.3.
6. **Règle ajoutée à `CLAUDE.md`** : toute lecture applicative filtre explicitement sur l'`org_id` du CSE résolu, même si la RLS le ferait déjà (un super-admin voit tous les CSE par la RLS). Contrôlée par `tests/unit/lectures-cse.test.ts` (exception nommée : lecture de sa propre adhésion dans `src/lib/session.ts`, par `user_id`).

**Exceptions de l'advisor** (CLAUDE.md, « security definer function executable ») : aucune nouvelle. `invite_admin` n'est exécutable que par `service_role` ; la liste fermée des fonctions réservées au serveur devient `can_join`, `invite_admin`, `record_join_attempt`, `set_org_module` (contrôlée par `10_isolation` et `20_org_public`).

**Impact Kollex** : une colonne de plus sur les invitations (`role`) ; toute invitation reprise de Kollex devient `member`. `organizations` et `memberships` : inchangées.

## 0. Constats préalables

- **`src/lib/tenant.ts` gère déjà un domaine racine à plusieurs niveaux.** `subdomainFromHost` garde l'hôte seulement s'il finit par `.<ROOT_DOMAIN>` et si ce qui précède est un seul niveau au bon format :
  - `demo-a.hub.bressia.fr` → `demo-a` ;
  - `x.demo-a.hub.bressia.fr` → aucun CSE (deux niveaux) ;
  - `demo-a.bressia.fr` et `bressia.fr` → aucun CSE (ne finissent pas par `.hub.bressia.fr`) ;
  - `hub.bressia.fr` → aucun CSE → 404 « CSE introuvable » (inchangé).

  Aucun changement de code n'est prévu, seulement les tests demandés.
- **Ports** : depuis T3, le port fait partie du domaine racine (règle testée). Avec `ROOT_DOMAIN=hub.bressia.fr`, `demo-a.hub.bressia.fr:443` → aucun CSE. Un navigateur n'envoie jamais `:443` en HTTPS, donc ce cas n'arrive que si quelqu'un le tape. Avec `ROOT_DOMAIN=hub.bressia.fr:3000`, `demo-a.hub.bressia.fr:3000` → `demo-a`. **Voir question 4.**
- **Adhérer directement en admin : impossible aujourd'hui.**
  - `join_org` donne toujours le rôle `member`, et une invitation n'a pas de rôle (comme dans Kollex).
  - Seul le serveur crée des comptes (inscriptions fermées), et aucune fonction ne change un rôle. **Voir question 1.**
- **Clé secrète : pas indispensable au script de démo.** Tout passe par l'API SQL d'administration (comme `db:push:dev`), sous le rôle `postgres`. Les membres fictifs sont créés comme dans `seed.sql` (format éprouvé en local et en CI), sans adresse e-mail : ils ne peuvent jamais se connecter. Le compte de Lucas, lui, sera créé par le vrai parcours de connexion (**voir question 2**).
- **hub-dev n'a encore aucun CSE** (constaté en T6a).
- **Super-admin et isolation.** Un super-admin lit, par les règles RLS, les CSE, membres et modules de tous les CSE. Lucas sera à la fois admin de demo-a et super-admin. J'ai relu chaque lecture des pages : elles filtrent toutes par le CSE de la session (`memberships`, `org_modules`, `organizations`) ou ne sont pas ouvertes au super-admin (`invitations`, `invitation_uses`, `audit_log`). Un test Playwright le prouvera (section 4).
- **Auteur des commits** : Kollex a constaté le 24/11 qu'un compte Vercel Hobby peut refuser de construire un commit d'un auteur non reconnu. Les commits de Kollex et du HUB ont le même auteur (`Claude`), et Kollex se déploie aujourd'hui. Si le problème réapparaît, la marche à suivre est notée dans `docs/vercel-setup.md`.

## 1. `docs/vercel-setup.md` (adapté de Kollex)

Étapes manuelles, dans l'ordre :

1. **Propagation DNS** (Windows, *Invite de commandes*) :
   - `nslookup -type=NS bressia.fr 8.8.8.8` → attendu : `ns1.vercel-dns.com` et `ns2.vercel-dns.com` ;
   - `nslookup -type=DS bressia.fr 8.8.8.8` → attendu : aucun enregistrement DS (DNSSEC désactivé ; sinon Vercel ne pourra pas émettre les certificats).
2. **Projet Vercel** : *Add New → Project*, dépôt `Helbeo/hub`, *Framework* Next.js, branche de production `main`. Région : déjà fixée à Paris (`cdg1`) par `vercel.json` ; vérifier *Settings → Functions → Function Region*.
3. **Domaines** :
   - *Domains* (niveau compte) : ajouter `bressia.fr`. La zone DNS est gérée par Vercel ; aucun enregistrement à saisir à la main.
   - Sur le projet, *Settings → Domains* : `hub.bressia.fr`, puis `*.hub.bressia.fr`. **Ne pas ajouter** `bressia.fr` ni `www.bressia.fr` au projet : ils restent réservés à la vitrine.
   - Ce qu'il faut voir : *Valid Configuration* (coche bleue) sur les deux domaines. Le certificat générique de `*.hub.bressia.fr` est émis par Vercel grâce à ses propres serveurs DNS. En ouvrant `https://demo-a.hub.bressia.fr`, le cadenas du navigateur indique un certificat valide, émis pour `*.hub.bressia.fr`.
4. **Variables (Production)** : le tableau de la demande. `SUPABASE_SECRET_KEY` et `JOIN_ATTEMPT_SECRET` sont cochées **Sensitive**, avec la commande de génération de `JOIN_ATTEMPT_SECRET`.
   - **Pourquoi le HUB a besoin de la clé secrète, contrairement à Kollex.** Les inscriptions sont fermées, et un compte ne naît que si `can_join` l'autorise. C'est donc le serveur qui, avec la clé secrète :
     - appelle `can_join` et `record_join_attempt` (réservées au serveur) ;
     - crée le compte (`auth.admin.createUser`).

     Kollex créait ses comptes de démo par script, avec des mots de passe, et n'en avait pas besoin en ligne. La clé ne quitte jamais le serveur : `server-only`, contrôle « clé secrète » du build, et test unitaire qui limite son usage à trois fonctions.
5. **Build et variables manquantes** :
   - aujourd'hui, en production, le build échoue sans `SUPABASE_SECRET_KEY` ou `JOIN_ATTEMPT_SECRET` (≥ 32 caractères) ; **je propose d'ajouter au même contrôle** `ROOT_DOMAIN` (nom d'hôte seul, sans `https://` ni port), `NEXT_PUBLIC_SUPABASE_URL` (`https://…supabase.co`), `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (`sb_publishable_…`) et `SUPABASE_ENV` (`dev` ou `prod`). Sinon, une faute de frappe dans `ROOT_DOMAIN` donnerait un site en ligne où tout est « CSE introuvable » ;
   - un build en échec ne casse rien : le dernier déploiement réussi reste en ligne ;
   - relancer : *Deployments → ⋯ → Redeploy* (une variable modifiée ne s'applique qu'au déploiement suivant).
6. **Préversions** : sans objet (une seule branche). Sur une préversion, `?cse=demo-a` fonctionne (base dev), jamais en production.
7. **Robots** : `robots.txt` interdit tout, `noindex` dans les pages et l'en-tête `X-Robots-Tag` : rien ne change, c'est déjà le cas partout.

## 2. `docs/supabase-setup.md` : Auth de hub-dev

Mise à jour du tableau existant (lignes 1 et 2) :

| Réglage | Valeur exacte |
|---|---|
| **Site URL** | `https://hub.bressia.fr` |
| **Redirect URLs** | deux lignes, et aucune autre : `https://*.hub.bressia.fr/**` et `http://*.localhost:3000/**` |

Le reste est inchangé (inscriptions fermées, modèle d'e-mail, durée du code).

## 3. Résolution du CSE : tests

Nouveaux cas dans `tests/unit/tenant.test.ts` avec `ROOT_DOMAIN=hub.bressia.fr`, en règles de production (`VERCEL_ENV=production`) :
- `demo-a.hub.bressia.fr` → `demo-a` ;
- `hub.bressia.fr`, `x.demo-a.hub.bressia.fr`, `demo-a.bressia.fr`, `bressia.fr` → aucun CSE ;
- les mêmes avec port, et `ROOT_DOMAIN=hub.bressia.fr:3000` ;
- `?cse=demo-a` ignoré en production ;
- liens générés (`orgUrl`) : `https://demo-a.hub.bressia.fr/connexion`.

`hub.bressia.fr` seul : déjà couvert par le proxy (404 « CSE introuvable », test Playwright existant sur le domaine racine).

## 4. Script de démo : `npm run demo:dev -- --admin-email <adresse>`

- **Garde-fous** :
  - même garde-fou de cible que `db:push:dev` (`assertDevTarget`), appelé avant toute requête ;
  - adresse obligatoire, vérifiée (format), passée seulement en argument : jamais écrite dans le dépôt ni dans `.env.local`. Un test vérifie que le dépôt ne contient aucune adresse de personne réelle dans les scripts ;
  - seul l'argument `--admin-email` est accepté.
- **Une seule requête SQL** : le fichier `supabase/tests/fixtures/demo-dev.psql` (rangé avec les tests, car `supabase test db` ne voit que `supabase/tests`), où l'adresse est insérée comme littéral SQL échappé.
- **Idempotent** : tout est « créer si absent » ; rien n'est supprimé ni écrasé, sauf le nom et la couleur des deux CSE de démo, remis à leur valeur de démo.
- **Contenu** :
  - `demo-a` « CSE Démo A » (bleu `#2563eb`) et `demo-b` « CSE Démo B » (vert `#16a34a`), sans domaine d'adresse autorisé (on n'entre que par invitation) ;
  - PRONOS actif sur demo-a, par `platform.set_org_module` (même appel que `module:dev`, journalisé ; sans effet s'il est déjà actif) ;
  - invitation nominative **admin** à l'adresse donnée sur demo-a (**question 1**), valable 30 jours. Le script en crée une nouvelle seulement si aucune n'est active et si la personne n'est pas déjà membre ;
  - 5 membres fictifs sur demo-b : Nora, Théo, Jade, Malik, Zoé.
    - Identifiants fixes, ce qui garantit l'idempotence.
    - Comptes **sans adresse e-mail**, sans identité de connexion et bloqués (`banned_until`) : ils ne peuvent jamais se connecter.
    - Marqués `created_by = 'hub_demo'`. Ils ne sont jamais purgés : la purge ne vise que `hub_join`, et ils ont une adhésion.
  - super-admin (**question 2**).
- **Fin du script** : il affiche ce qui a été créé ou trouvé, et l'étape suivante.
- **Tests** :
  - unitaires : arguments, refus sans `--admin-email` ou avec une adresse invalide, garde-fou avant toute requête, échappement de l'adresse, aucune adresse personnelle dans le dépôt ;
  - pgTAP (`50_demo_dev.test.sql`) : le **vrai fichier SQL** est exécuté deux fois sur la base de test. Les contrôles :
    - mêmes comptes au second passage, rien en double ;
    - l'adresse donnée adhère en **admin** à demo-a ;
    - les membres fictifs n'ont ni adresse ni identité, et sont bloqués ;
    - PRONOS est actif sur demo-a seulement.

## 5. Bloquer la mise en ligne si la CI est rouge

- **Recommandé : « Deployment Checks » de Vercel.** *Settings → Deployment Checks* du projet → ajouter les trois vérifications de la CI : « Lint, types, build », « Tests de la base (pgTAP, RLS) », « Tests navigateur (Playwright) ».
  - Vercel construit le déploiement de `main`, mais ne le met en ligne sur `hub.bressia.fr` qu'une fois les trois vertes. Si l'une échoue, la version précédente reste en ligne.
  - Les noms des trois tâches sont uniques, comme Vercel le demande.
  - **Coût** : 0 €. Selon l'annonce de Vercel, la fonction est disponible pour tout projet relié à GitHub ; je le vérifierai à l'écran de l'offre Hobby lors de ta mise en place.
  - Délai : la mise en ligne attend la fin de la CI (environ 5 à 8 min au lieu de 1 à 2).
  - Prérequis : *Settings → Environments → Production*, attribution automatique du domaine de production activée (réglage par défaut).
- **Repli**, si l'offre ne l'inclut pas :
  - couper le déploiement automatique (`vercel.json`, `git.deploymentEnabled.main: false`) ;
  - ajouter à la CI une 4ᵉ tâche qui déploie avec la CLI Vercel, après les trois autres. Il faut 3 secrets GitHub (`VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`) : gratuit, mais plus de pièces à entretenir.

## 6. Notes

- **Vercel Hobby** : usage non commercial seulement. Passage en **Pro** (payant, par membre de l'équipe) avant le premier CSE payant.
- **SMTP intégré de Supabase** :
  - il n'envoie qu'aux adresses des membres de l'équipe du projet Supabase, et seulement quelques e-mails par heure (limite visible dans *Authentication → Rate Limits*) ;
  - suffisant pour toi seul. Un SMTP dédié (décision ouverte depuis T4) sera nécessaire avant tout autre utilisateur ;
  - pendant le test, un code non reçu peut venir de cette limite : attendre avant de redemander.
- **Domaine définitif : ce qu'il faudra changer** :
  1. Vercel : variable `ROOT_DOMAIN`, puis **Redeploy** ;
  2. Vercel : domaines du projet (`<nouveau>` et `*.<nouveau>`), et zone DNS du nouveau domaine ;
  3. Supabase Auth : **Site URL** et **Redirect URLs** ;
  4. le modèle d'e-mail : rien à changer (il utilise `{{ .RedirectTo }}`, calculé à partir du domaine de la page) ;
  5. les affiches QR déjà imprimées : à **réimprimer** (le QR contient l'adresse complète) ;
  6. les liens déjà envoyés aux admins (invitations, liens de connexion) : à renvoyer ;
  7. les sessions ouvertes : le cookie est lié au sous-domaine, donc tout le monde se reconnecte une fois ;
  8. l'en-tête `Strict-Transport-Security`, les PWA installées sur l'écran d'accueil (à réinstaller) ;
  9. la documentation (`vercel-setup.md`, `supabase-setup.md`, README).

  Le code ne contient pas `bressia.fr` (seulement les tests et la documentation) : aucun changement de code.

## 7. Autres changements de code prévus

- `scripts/check-server-secrets.mjs` → contrôle des variables de production (section 1, point 5), avec ses tests.
- **Seed local** : un compte `super@demo-a.test`, admin de demo-a **et** super-admin. Nouveau test Playwright : sur ses pages (accueil, tuiles, `/admin/membres`, `/admin/invitations`), rien de demo-b n'apparaît. Le même contrôle porte sur demo-b vu depuis ce compte (« Votre compte appartient au CSE Démo A »).
- Migration si l'option A de la question 1 est retenue.

## Questions (posées avant validation ; réponses : section « Décisions »)

1. **Adhérer directement en admin** :
   - **A (recommandé)** : une colonne `role` sur les invitations (`member` par défaut ; `admin` seulement pour une invitation nominative à usage unique).
     - `join_org` donne ce rôle à l'adhésion.
     - Une nouvelle fonction `platform.invite_admin(sous-domaine, adresse, expiration)`, réservée au serveur et journalisée, crée l'invitation. `create_invitation`, utilisée par les admins de CSE, reste limitée aux invitations de membres.
     - Un seul passage du script. C'est aussi le chemin dont on aura besoin pour **chaque nouveau CSE** (son premier admin).
     - Écart Kollex : une colonne de plus, et toute invitation Kollex devient `member`.
   - **B** : promotion après adhésion, avec `platform.set_member_role(sous-domaine, adresse, rôle)`, réservée au serveur et journalisée. Tu rejoins demo-a en membre, puis on relance le script, qui te passe admin. Aucun changement de `join_org`, mais deux passages.
2. **Super-admin** : `platform_admins` désigne un compte existant, or ton compte n'existera qu'à ta première connexion.
   - **A (recommandé)** : le script te passe super-admin dès que ton compte existe. Il suffit de le relancer après ta première connexion ; il le dit lui-même. Ton compte est ainsi créé par le vrai parcours, qui est aussi ce qu'on veut tester.
   - **B** : le script crée ton compte en SQL dès le premier passage, comme `seed.sql`. Un seul passage, mais ton vrai compte serait fabriqué hors du parcours normal, dans le format interne de Supabase Auth.
3. **Qui lance `demo:dev` ?**
   - **A** : moi, depuis cet environnement, avec ton adresse que tu me confirmes dans la conversation. Elle part seulement vers hub-dev et n'est écrite nulle part.
   - **B** : toi, sur ton PC (Node, et `SUPABASE_ACCESS_TOKEN` dans `.env.local`).
4. **Ports** : garder la règle actuelle (`demo-a.hub.bressia.fr:443` → « CSE introuvable »), plus stricte et sans effet pour un navigateur ? Je le recommande. Sinon, j'ignore les ports par défaut (`:443`, `:80`).
5. **Deployment Checks** : d'accord pour la solution Vercel (gratuite), avec la CLI dans la CI en repli si l'offre Hobby ne la propose pas ?

Dès que tu valides, je code. Puis je pousse, j'attends la CI verte, j'applique la migration avec `db:push:dev` s'il y en a une, et je te donne la liste ordonnée OVH → Vercel → Supabase, puis la procédure de test sur ton téléphone.

## Tests réalisés et preuves (04/12/2026)

- Unitaires : 86 réussis (dont `tenant` avec `hub.bressia.fr`, `production-env`, `lectures-cse`, `demo-dev`).
- pgTAP : 578 réussis, 8 fichiers, dont `45_invitation_role` (34) et `50_demo_dev` (26, le vrai script exécuté quatre fois).
- Playwright : 35 réussis, dont `08-super-admin` (accueil, `/admin/invitations`, `/admin/membres`, `/pronos` : rien de demo-b dans le HTML).
- Preuves par la casse :
  - `join_org` forcé en `member` → `45_invitation_role` échoue ;
  - filtre `org_id` retiré de `modules.ts` → `lectures-cse` échoue ;
  - filtre `org_id` retiré de `/admin/membres` → `08-super-admin` échoue (« Démo B » apparaît) ;
  - condition « déjà membre » retirée du script de démo → `50_demo_dev` échoue.
- CI verte sur le commit `2e80952` (exécution 47448202946).

## Application sur hub-dev (04/12/2026)

- `db:push:dev` : essai à blanc (1 migration), puis `20261208000008_invitation_role.sql` appliquée.
- Advisors sécurité : les 6 alertes connues (`get_org_public` ×2, `join_org`, `create_invitation`, `revoke_invitation`, `remove_member`), aucune nouvelle. Performance : index pas encore utilisés (INFO) seulement.
- Droits vérifiés en lecture seule : `invite_admin` exécutable par `service_role` seulement (ni `anon` ni `authenticated`) ; colonne `invitations.role` présente.

## Second passage de `demo:dev` : super-admin (05/12/2026)

Après la première connexion de Lucas sur demo-a (lien et code validés), `NODE_USE_ENV_PROXY=1 npm run demo:dev -- --admin-email <adresse>` relancé. État de la base comparé avant / après : seule différence, l'ajout de son compte dans `platform.platform_admins`. Rien d'autre ne change : CSE (noms, couleurs), invitation déjà utilisée non recréée, son rôle admin sur demo-a, 5 membres fictifs de demo-b, PRONOS actif sur demo-a seulement, journal d'audit (3 lignes, `set_org_module` sans effet sur un module déjà actif).
