# Plan — T5d : codes collectifs, affiche QR et retrait d'un membre

> Réponse à `docs/phases/demande-t5d.md`. Plan validé par Lucas le 04/12/2026 (réponses enregistrées dans la demande).

## Statut : terminé (04/12/2026)

## 1. Migration `20261206000006_collective_codes.sql`

### Codes collectifs

- `platform.invitations.max_uses` : `integer not null default 1`, entre 1 et 2000. 1 = usage unique : c'est le cas par défaut, et tout code venu de Kollex reçoit 1.
- Contrainte `invitations_collective_check` : un code à plusieurs utilisations n'est **jamais nominatif** et a **toujours une date d'expiration**.
- `platform.invitation_uses (id, invitation_id, org_id, user_id, used_at)` : une ligne par adhésion par invitation.
  - Clés étrangères composites : `(invitation_id, org_id)` vers `invitations` ; `(user_id, org_id)` vers `memberships`, donc toujours un membre du **même** CSE.
  - Lecture : admins de leur CSE seulement (RLS + GRANT `select`). Aucune écriture directe (aucun GRANT d'écriture) : seul `join_org` y écrit.
  - Reprise des invitations déjà utilisées (`used_at`) au moment de la migration.
- Pour `max_uses = 1`, `used_at` / `used_by` restent remplis comme avant (compatibilité Kollex et T5c). Pour un code collectif, ils restent vides : le compteur est le nombre de lignes de `invitation_uses`.

### Règle d'entrée (`platform_private.join_right`, `can_join`, `join_org`)

- Un code est valide s'il n'est ni révoqué, ni expiré, et si son nombre d'utilisations est inférieur à `max_uses`.
- **Adhésions simultanées.** `join_right` verrouille la ligne de l'invitation (`for update`), puis compte les utilisations dans une nouvelle requête. Une deuxième adhésion attend la fin de la première, puis voit sa ligne et refuse si la dernière place est prise. Même verrou pour un code à usage unique.
- `can_join` (serveur, avant connexion) passe par la même règle et ne consomme rien.
- Refus : même message neutre qu'un code faux (aucun indice sur l'existence du code ni sur les places restantes).

### `create_invitation(p_email, p_expires_at, p_max_uses default 1)`

- Messages : « Nombre d'utilisations invalide : entre 1 et 2000. », « Un code collectif ne peut pas être nominatif. », « Un code collectif doit avoir une date d'expiration. »
- La base garde son plafond d'un an ; l'application limite à 90 jours (réponse 4).

### `platform.remove_member(p_user_id uuid)` (réponses 1 à 3)

- Réservée aux admins, dans leur propre CSE. Ordre :
  1. verrou des lignes admin du CSE ;
  2. contrôles : appelant admin, pas lui-même, membre du même CSE (sinon « Membre introuvable. », même réponse pour un compte d'un autre CSE), pas le dernier admin.
  Un admin peut retirer un autre admin (réponse 3). Deux admins qui se retirent l'un l'autre en même temps : le verrou les fait passer l'un après l'autre, le second est refusé (« dernier admin »).
- Supprime la membership. Le compte de connexion reste : à sa prochaine visite, la personne est « sans CSE » (page `/bienvenue`).
- Ses utilisations de codes restent comptées : la place reste prise, la ligne garde `user_id` à null, affichée « ancien membre » (réponse 2).
- **Blocage du retour (réponse 1, option B).** Le retrait inscrit le compte dans `platform_private.org_removals` (table interne, jamais exposée). Ce compte ne peut plus rejoindre ce CSE, ni par code, ni par domaine, ni par une invitation nominative antérieure. Seule une **nouvelle invitation nominative à son adresse, créée après le retrait**, lève le blocage.
- Journal (`audit_log`, identifiants seulement, jamais d'adresse ni de nom) : `remove_member {user_id}`, `block_member {user_id}`, et à la levée `unblock_member {user_id, invitation_id}`.

> **Limite du blocage, à connaître.** Le blocage est lié au compte : un intrus peut revenir avec une autre adresse. La vraie parade est la **révocation du code**. C'est pourquoi la fenêtre de retrait propose « Révoquer aussi le code XXXX-… (il faudra réimprimer l'affiche) » quand le membre a rejoint par un code collectif encore actif.

### Droits et advisors

- `authenticated` : `execute` sur `create_invitation(text, timestamptz, integer)` et `remove_member(uuid)` (l'ancienne signature de `create_invitation` est supprimée).
- La liste nommée des exceptions advisor (« security definer function executable ») compte désormais 6 entrées : `get_org_public` (anon et authenticated), `create_invitation`, `join_org`, `remove_member`, `revoke_invitation`. Contrôlée par `20_org_public`.

## 2. Écarts avec Kollex (pour la future migration)

| Sujet | Kollex | HUB | Mapping |
|---|---|---|---|
| Utilisations d'un code | une seule (`used_at`, `used_by`) | `max_uses` + `invitation_uses` | code Kollex → `max_uses = 1`, une ligne `invitation_uses` par invitation utilisée |
| `remove_member` : paramètre | `p_user` | `p_user_id` | renommage |
| `remove_member` : effet | supprime le **compte de connexion** (et profil, cartes, quêtes…), annule les échanges en attente | supprime seulement la **membership** ; le compte reste « sans CSE » et bloqué pour ce CSE | à revoir quand Kollex deviendra un module : les données Kollex du membre devront être traitées par le module (`kollek_*`) |
| Retirer un admin | interdit | permis, sauf soi-même et le dernier admin | — |
| Journal du départ | garde le nom affiché | identifiants seulement | — |
| Blocage du retour | aucun (le compte est supprimé) | `platform_private.org_removals` | table propre au HUB |

## 3. Application

- **`/admin/invitations`** :
  - choix « Code individuel » / « Code collectif (affichage) » ;
  - pour un code collectif : la phrase d'avertissement de Lucas (réponse 5), le nombre maximal d'utilisations (200 par défaut, de 2 à 2000) et l'expiration obligatoire (90 jours au plus). Contrôles dans le formulaire **et** dans l'action serveur ;
  - la liste affiche « 37 / 200 utilisations », le statut « Complet » quand toutes les places sont prises, et un dépliant « Membres qui l'ont utilisé (n) » (nom affiché, date ; « ancien membre » après un retrait) ;
  - lien « Affiche » pour un code collectif actif.
- **`/admin/invitations/[id]/affiche`** : A4 sur fond blanc.
  - Contenu : nom du CSE, QR du lien `/rejoindre?code=…`, code en clair, 3 étapes, adresse à saisir sans QR, date d'expiration en toutes lettres, bouton « Imprimer » (`window.print`).
  - À l'impression (`@media print`, `@page A4`), seule l'affiche sort : ni l'en-tête de l'admin, ni le bouton.
  - Uniquement pour un code collectif actif de son CSE, sinon « introuvable ».
- **`/admin/membres`** :
  - pour chaque membre : nom, rôle, date d'arrivée et code utilisé (en clair s'il est encore actif, sinon « XXXX-… »). Le bouton « Retirer du CSE » ouvre un dialogue de confirmation, avec la case de révocation quand elle s'applique ;
  - pas de bouton pour soi-même ni pour le dernier admin ; la base revérifie tout ;
  - l'action serveur vérifie, sous RLS, que le code à révoquer est bien celui que ce membre a utilisé.
- Menu de l'espace admin : Invitations · Membres · Accueil. Chaque page et chaque action appellent la garde (règle de T5c, contrôlée par le test unitaire).

### Bibliothèque QR : `qr` (Paul Miller), 0.7.2

- **Légère** : aucune dépendance, utilisée **côté serveur uniquement** (rien n'est envoyé au navigateur).
- **Maintenue** : même auteur que `noble-hashes`/`noble-curves` (bibliothèques auditées et très utilisées), publications régulières, code TypeScript.
- **Usage** : en mode « raw » (matrice de modules), transformée en un seul `<path>` SVG rendu par React. Pas de `dangerouslySetInnerHTML`. Correction d'erreur « medium », marge de 4 modules (norme).
- **Décodeur** fourni (`qr/decode.js`) : le test unitaire redessine le SVG produit et vérifie qu'il se relit exactement en lien `<cse>.<domaine>/rejoindre?code=…`.
- **Écartées** :
  - `qrcode` (node-qrcode) : plusieurs dépendances, maintenance ralentie ;
  - `qrcode.react` : rendu côté client.

## 4. Tests

- **pgTAP** (`30_codes_collectifs.test.sql`, 449 contrôles au total) :
  - codes collectifs : contraintes de la table, `create_invitation`, usages jusqu'à la limite puis refus, codes expirés ou révoqués refusés, `can_join` identique à `join_org` ;
  - `remove_member` : droits, soi-même, dernier admin, autre CSE, place gardée (« ancien membre »), blocage, levée par invitation nominative récente, journal ;
  - isolation de `invitation_uses` ;
  - liste nommée des exceptions advisor (`20_org_public`).
  - **Concurrence réelle** : deux vraies connexions (extension `dblink`, créée seulement dans la transaction du test) tentent la dernière place en même temps. Une seule réussit, de même pour un code à usage unique et pour deux admins qui se retirent mutuellement. Les données de ces trois cas sont validées puis supprimées au début et à la fin du test.
- **Unitaires** : places, compteur, statut « complet », type ; QR relu par le décodeur.
- **Playwright** (`06-collectif.spec.ts`) :
  - création d'un code collectif (avertissement, 200 par défaut) ; affiche (QR, code, 3 étapes, expiration, rendu impression) ; deux adhésions ; « 2 / 200 utilisations » et les deux noms ;
  - retrait d'un membre avec révocation du code : le code est « Révoquée », toujours « 1 / 200 », « ancien membre » ; le membre retiré retombe sur `/bienvenue` et son retour est refusé ;
  - captures `10-affiche-qr` et `11-admin-membres`.
- **Preuves** :
  - verrou de ligne retiré dans `join_right` et `remove_member` → les tests de concurrence échouent (contrôles 81 à 83 et 86) ;
  - advisor local (splinter) : exactement les 6 alertes voulues.

## 5. Impact

- **Isolation entre CSE** :
  - toute nouvelle donnée porte `org_id` et des clés composites (une utilisation ne peut lier qu'un membre et une invitation du même CSE) ;
  - lecture admin de son CSE seulement ;
  - `remove_member` n'agit que dans le CSE de l'appelant ;
  - le blocage est par CSE : un compte retiré de demo-b peut rejoindre un autre CSE.
- **Risque accepté (réponse 5)** : quiconque voit l'affiche peut rejoindre. Les parades sont le nombre de places, l'expiration, la liste des membres qui ont utilisé le code, le retrait et la révocation.
- **Migration de Kollex** : simple mapping (voir le tableau des écarts).

## 6. Application sur hub-dev

- CI verte sur `da2b44f` (lint, types, build, unitaires 66, pgTAP 449, Playwright 32).
- Essai à blanc puis `db:push:dev` (cible vérifiée : hub-dev) : `20261206000006_collective_codes.sql` appliquée.
- Advisors de hub-dev :
  - sécurité : exactement les 6 exceptions voulues (`get_org_public` ×2, `create_invitation`, `join_org`, `remove_member`, `revoke_invitation`) ;
  - performance : 15 INFO « index inutilisé » (base vide).
- Droits vérifiés en lecture seule :
  - RLS active sur `invitation_uses` et `org_removals` ;
  - `invitation_uses` : lecture seule pour `authenticated` (aucune écriture), rien pour `anon` ;
  - `org_removals` : aucun droit pour `anon` et `authenticated` ;
  - `remove_member` : exécutable par `authenticated`, pas par `anon` ;
  - une seule version de `create_invitation` (à 3 paramètres).

## 7. Vérification manuelle

1. **Captures de la CI** (Actions → dernier passage → artefact `captures-ecrans`) : `10-affiche-qr` (affiche A4) et `11-admin-membres` (dialogue de retrait avec la case « Révoquer aussi le code… »).
2. **En local** (`npm run db:reset`, `npm run dev`, Mailpit sur http://127.0.0.1:54324), connecté avec `admin@demo-b.test` sur http://demo-b.localhost:3000 → « Administration » :
   - « Code collectif (affichage) » : la phrase d'avertissement apparaît, 200 par défaut, expiration obligatoire (90 jours au plus) → « Créer le code collectif » ;
   - « Ouvrir l'affiche à imprimer » : nom du CSE, QR, code, 3 étapes, date ; « Imprimer » → l'aperçu ne montre que l'affiche ;
   - scanner le QR avec un téléphone : il ouvre `demo-b.localhost:3000/rejoindre?code=…` (le lien ne s'ouvre pas depuis le téléphone en local ; il s'ouvrira en vrai sur le domaine du CSE) ;
   - dans deux fenêtres privées, ouvrir le lien, se connecter avec deux adresses quelconques, rejoindre → dans l'admin : « 2 / 200 utilisations » et les deux noms dans « Membres qui l'ont utilisé » ;
   - « Membres » : retirer l'une des deux personnes en cochant « Révoquer aussi le code… » → elle disparaît, le code est « Révoquée », toujours « 2 / 200 » avec « ancien membre » ;
   - dans sa fenêtre, recharger : page `/bienvenue` ; « Rejoindre » → refus ;
   - créer une invitation nominative à son adresse → elle peut rejoindre de nouveau.
3. **Gardes** : pas de bouton « Retirer » sur sa propre ligne ; avec un seul admin, pas de bouton sur l'admin.
