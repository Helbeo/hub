# Plan — T5c : administration des invitations

> Réponse à `docs/phases/demande-t5c.md`. Plan validé par Lucas le 04/12/2026 (réponses enregistrées dans la demande).

## Statut : en cours

## Aucune migration

Tout passe par ce qui existe depuis T5a : lecture des invitations, des membres et du CSE sous RLS (admins de leur CSE), écritures par `platform.create_invitation` et `platform.revoke_invitation`.

## 0. Verrou de sécurité (issu de T5b)

Les comptes créés par le serveur sont confirmés d'office : la seule preuve de possession de l'adresse est l'ouverture de session par le lien ou le code reçu. Toute autre méthode de connexion contournerait cette preuve.

- **`CLAUDE.md`** (Règles absolues) : « Aucune autre méthode de connexion (mot de passe, anonyme, OAuth, téléphone) ne doit être activée sans revoir join_org et la création de compte par le serveur. »
- **Contrôle dans la CI** (`tests/unit/auth-config.test.ts`, lancé par `npm run build`) : lit `supabase/config.toml` section par section et échoue si :
  - un interrupteur `enabled`, `enroll_enabled`, `verify_enabled` ou `enable_*` vaut `true` hors d'une **liste fermée** (`auth.enabled`, `auth.enable_refresh_token_rotation`, `auth.email.enabled`, `auth.email.double_confirm_changes`) : SMS, MFA par téléphone, `external.*`, `web3.*`, `third_party.*`, `oauth_server`, connexion anonyme, liaison manuelle des comptes… et toute section ajoutée plus tard ;
  - `enable_signup`, `enable_anonymous_sign_ins` ou `enable_manual_linking` ne valent pas explicitement `false`.
- **Mot de passe** : Supabase n'a pas d'interrupteur distinct (le fournisseur « Email » couvre lien, code et mot de passe). Verrou : inscriptions fermées (contrôlé ci-dessus) et aucun mot de passe posé par le serveur (`createUser({ email, email_confirm: true })`, contrôlé depuis T5b). Un membre connecté pourrait se choisir un mot de passe : sans danger, il a déjà prouvé la possession de l'adresse.
- **`docs/supabase-setup.md`** : liste des fournisseurs à garder désactivés sur hub-dev (vérification manuelle par Lucas : le jeton de Claude n'a pas le droit de lire la configuration Auth, `auth_config_read`).

## 1. Garde de l'espace `/admin`

- `src/app/admin/layout.tsx` : seule une session `ok` (compte membre du CSE de l'adresse) avec le rôle `admin` voit le contenu ; sinon `notFound()`. La page est rendue **à l'intérieur** de la garde : rien de l'espace admin n'est produit avant le contrôle.
- La règle elle-même est dans `src/lib/admin.ts` (`estAdminDuCse`, testée seule) et `getAdminSession()` ; les actions serveur la revérifient (une action est appelable sans passer par le layout) ; la base vérifie encore (`create_invitation`, `revoke_invitation`).
- **Complément découvert pendant la réalisation** : la documentation de Next 16 (guide *Authentication*, « Layouts and auth checks ») précise qu'un layout n'empêche pas la page de s'exécuter ni d'apparaître dans la réponse. La garde reste centralisée (une seule règle, `estAdminDuCse`, et un seul point d'entrée, `exigerAdmin`) et le layout l'appelle ; **chaque page et chaque action de `/admin` l'appelle aussi**. Un test unitaire le vérifie pour tout fichier de `src/app/admin` (et refuse tout autre type de fichier, comme une route d'API).
- Aucune métadonnée (titre d'onglet) propre à l'espace admin : elle partirait avant la garde (contrôlé par le même test).
- Les libellés de l'interface d'administration (« Nouvelle invitation »…) figurent dans un fichier JavaScript public, comme toute l'interface du site ; aucune donnée (code, nom, adresse) n'y est. Le contenu de la page « introuvable » n'y fait pas référence.
- Page « introuvable » en français (`src/app/not-found.tsx`), la même pour toute adresse inconnue.
- `/admin` seul : pas de page pour l'instant (introuvable pour tous).

### Écart accepté : statut HTTP 200 (réponse 1 de Lucas)

Avec `cacheComponents` (Next 16), la garde s'exécute pendant la requête, après l'envoi de l'enveloppe de la page : un refus affiche la page « introuvable » avec `noindex`, mais le statut HTTP reste **200** (documentation Next : « A request-time check inside the page runs after the shell is sent… so the status remains 200 »). Une adresse inexistante renvoie un vrai 404. Lucas l'accepte : savoir que `/admin` existe ne révèle rien ; ce qui compte est qu'aucun contenu admin ne parte. Les tests vérifient donc : « introuvable » affiché, `noindex`, et aucun texte de l'espace admin dans la réponse HTML.

## 2. `/admin/invitations`

- **Liste** (sous RLS, plus récente d'abord) : type (nominative / code), adresse ou code, statut (active, utilisée par X, expirée, révoquée), créée par, date de création, date d'expiration. Noms = noms affichés des membres du CSE (clés étrangères composites de T5a), jamais leur adresse ; membre parti → « ancien membre ».
- **Code affiché** : en clair pour une invitation active ; sinon les 4 premiers caractères seulement (« DEMB-… ») (réponse 3).
- **Création** : adresse facultative ; date d'expiration par défaut dans 30 jours, au plus dans 90 jours, valable jusqu'à 23 h 59 heure de Paris (comme Kollex). Contrôle dans le formulaire **et** dans l'action serveur ; la base garde ses règles de T5a (14 jours par défaut, 1 an au plus : écart voulu, réponse 2). Messages de la base (« Adresse e-mail invalide. ») affichés sur la page, jamais dans l'adresse.
- **Après création** : invitation par code → lien complet `<cse>.<domaine>/rejoindre?code=…` et bouton « Copier » ; nominative → consigne d'envoyer à la personne le lien de connexion du CSE (`<cse>.<domaine>/connexion`), avec « Copier ». « Copier » aussi sur chaque invitation active de la liste.
- **Liens** : construits par une seule fonction (`orgUrl`, reprise de `orgLoginUrl`) : sous-domaine ; `?cse=` seulement en dev sans sous-domaine.
- **Révocation** : dialogue de confirmation (base-ui, pas d'`alert()`), puis `revoke_invitation` et liste mise à jour.
- **Domaines** (lecture seule) : « Les adresses @demo-a.test peuvent rejoindre sans invitation. » ; sans domaine : « Aucun domaine : seules les invitations permettent de rejoindre. »

## 3. Accueil

Lien « Administration » → `/admin/invitations`.

## Tests

- **Unitaires** : contrôle de `config.toml` (prouvé en le cassant) ; statut d'une invitation ; code affiché ; liens ; validation de l'expiration (vide, mal formée, passée, au-delà de 90 jours) ; les actions de `/admin` vérifient le rôle.
- **Playwright** (`05-admin.spec.ts`) :
  - l'admin de demo-b crée un code, le copie (presse-papiers), un nouvel utilisateur rejoint avec, statut « utilisée par … » ;
  - l'admin révoque un code ; le lien ne permet plus d'adhérer (même message neutre, aucun e-mail) ; capture `09-admin-revocation` (dialogue ouvert) ;
  - invitation nominative créée puis utilisée ;
  - refus pour un visiteur, un membre, un compte sans CSE et un admin d'un autre CSE (cookies de session de demo-b recopiés vers demo-a : une connexion normale le déconnecte sur place) : « introuvable », `noindex`, aucun texte admin dans le HTML ;
  - capture `08-admin-invitations`.
- **Preuves** : contrôle de `config.toml` cassé (connexion anonyme et Google activées) → échec ; garde retirée d'une page → échec du test unitaire ; garde ouverte à tous les membres → échec du test Playwright de refus (contenu admin envoyé au membre).
- **pgTAP** : inchangé (pas de migration), 348 contrôles.

## Impact

- **Isolation entre CSE** : aucune donnée nouvelle ; lectures sous RLS (invitations, membres et domaines du seul CSE de l'admin) ; écritures par les fonctions de T5a, qui agissent dans le CSE de l'appelant.
- **Migration de Kollex** : même modèle de données ; seule différence d'usage, la limite de 90 jours appliquée par l'application.

## Application sur hub-dev

À compléter après la CI.

## Vérification manuelle

À compléter après la CI.
