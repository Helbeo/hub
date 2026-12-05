# Plan — T6d : aucun e-mail de connexion pour une adresse qui n'a rien à faire sur ce CSE

> Réponse à `docs/phases/demande-t6d.md`.

## Statut : terminé le 05/12/2026 (décisions en section 6, résultats en section 8) ; reste la vérification manuelle (7)

## 1. Constat : le cas n'est pas couvert, et c'est même l'inverse qui est voulu et testé

- `src/app/connexion/actions.ts`, `envoyerSiAutorise` : appelle `canJoin` (fonction `platform.can_join`), puis `decideEnvoi` (`src/lib/adhesion.ts`). Si `can_join` répond non, **l'e-mail part quand même** dès que le compte existe : `decideEnvoi` renvoie `{ envoyer: true, creerCompte: false }` et `signInWithOtp` (avec `shouldCreateUser: false`) envoie à tout compte existant.
- Conséquence : un membre de demo-a qui demande un lien sur demo-b le reçoit. Après le clic, `terminerConnexion` (`src/lib/connexion.ts`) le déconnecte sur demo-b et affiche « Votre compte appartient au CSE Démo A ».
- C'est le comportement prévu en T4 (`CLAUDE.md`, section Architecture : « compte membre d'un autre CSE → page « Votre compte appartient au CSE X » ») et prouvé par le test e2e `03-connexion.spec.ts`, « membre de demo-a qui se connecte sur demo-b : « autre CSE », puis déconnecté sur demo-b ».
- Un compte existant sans CSE et sans droit (ex. membre retiré) reçoit aussi un e-mail aujourd'hui, puis `join_org` le refuse sur `/bienvenue` (tests `03-connexion` « compte sans CSE, non autorisé » et `04-adhesion` « code d'invitation faux, compte existant sans CSE »).
- Les e-mails envoyés n'ouvrent rien d'interdit (la session est refusée ou fermée) : il n'y a pas de fuite de données. Mais recevoir l'e-mail, ou non, révèle à la personne qui possède la boîte que l'adresse existe sur la plateforme. La nouvelle règle supprime cet e-mail.

## 2. Bonne nouvelle : la règle existe déjà en SQL

`platform.can_join(p_subdomain, p_email, p_code)` (dernière version : `20261206000006_collective_codes.sql`, réservée à `service_role`) répond déjà exactement à la question « cette adresse a-t-elle sa place sur CE CSE ? » :

| Cas | `can_join` |
|---|---|
| compte membre de ce CSE | oui |
| compte membre d'un **autre** CSE | **non** (même avec une invitation ou le bon domaine) |
| invitation en cours vers ce CSE (nominative, ou code du cookie `hub_invitation`, collectif compris) | oui |
| domaine e-mail autorisé de ce CSE | oui (sauf membre retiré) |
| membre retiré de ce CSE | non (sauf nouvelle invitation nominative) |
| sinon (adresse inconnue, etc.) | non |

Elle est testée en pgTAP cas par cas pour concorder avec `join_org` (`25_invitations.test.sql`, section 4). **Aucune nouvelle fonction SQL n'est donc nécessaire** (si la décision 1 est A) : il suffit que le serveur arrête d'envoyer quand elle répond non.

## 3. Changements prévus

### 3.1 Étape 1 (demande de lien) : un seul chemin de refus
- `decideEnvoi` (`src/lib/adhesion.ts`) : `envoyer = essais sous la limite ET peutRejoindre`. Plus de « sinon, envoyer si le compte existe ». `creerCompte` reste égal à `envoyer` (sans effet si le compte existe : `email_exists`, comme aujourd'hui).
- Le contrôle reste où il est : dans la Server Action `demanderConnexion`, côté serveur, **avant** tout appel à `signInWithOtp`. `can_join` est appelée avec la clé secrète (`src/lib/supabase/admin.ts`, `server-only`) ; rien ne part vers le navigateur, son résultat n'est jamais renvoyé.
- **Réponse identique dans tous les cas** (déjà en place, inchangé) : même redirection `303` vers `/connexion?etape=code`, même cookie `hub_login_email`, même texte « Si un compte existe pour cette adresse… », délai minimal de 1,5 s.
- **Temps de réponse** : adresse inconnue et adresse d'un autre CSE suivent exactement le même code : `record_join_attempt`, puis `can_join` (une requête SQL chacune), puis rien, puis l'attente jusqu'à 1,5 s. Seule différence : à l'intérieur de `can_join`, un retour anticipé pour l'autre CSE, contre une recherche d'invitation pour l'adresse inconnue. L'écart est inférieur à la milliseconde et noyé dans le plancher de 1,5 s. Mieux qu'aujourd'hui : un refus n'appelle plus du tout Supabase Auth, alors qu'avant l'adresse inconnue faisait un appel `signInWithOtp` refusé.
- Envoi réel : traité par la décision 3 (section 6). L'envoi part après la réponse (`after()`), donc « envoyé » et « refusé » répondent aussi dans le même temps.

### 3.2 Code ou lien utilisé sur le mauvais CSE : refus neutre
Cas restant : une personne demande un code sur demo-a, puis le saisit sur `demo-b/connexion` (après y avoir tapé son adresse, ce qui n'envoie rien). Le code est valable pour Supabase, qui n'attache pas un code à un CSE. Même cas pour un lien de demo-a dont on modifie le sous-domaine.
- `terminerConnexion` reçoit l'origine (`"code"` ou `"lien"`). Cas `wrong-org` : déconnexion locale (comme aujourd'hui), puis **le même message qu'un code faux** (`/connexion?etape=code&erreur=code` : « Code incorrect ou expiré… ») ou qu'un lien invalide (`/auth/confirmer?erreur=lien`). Plus de redirection vers `/connexion/autre-cse`. Rien ne révèle que le code était bon.
- Le code est consommé par `verifyOtp` (il faut le vérifier pour savoir à qui il appartient) ; la personne en redemande un sur son propre CSE. Acceptable : c'est elle qui s'est trompée de CSE.

### 3.3 Tests
- **Unitaires** : `tests/unit/adhesion.test.ts`, nouvelle table de `decideEnvoi` (refusé → rien, ni création ni envoi).
- **e2e (Playwright)**, `03-connexion.spec.ts` :
  - **remplace** « membre de demo-a qui se connecte sur demo-b : « autre CSE » » par « membre de demo-a sur demo-b/connexion → aucun e-mail, message neutre ». Comparaison avec une adresse inconnue, demandée sur le même CSE : même URL d'arrivée, même code HTTP de la réponse de l'action, même texte, même cookie posé, les deux entre 1,5 s et 3 s, aucun e-mail dans Mailpit pour l'une comme pour l'autre ;
  - **cas inverse** : le même membre de demo-a reçoit toujours son e-mail sur demo-a et se connecte (déjà couvert par « lien de l'e-mail puis bouton « Me connecter » », vérifié de nouveau dans le même test) ;
  - **nouveau** : « code de demo-a saisi sur demo-b → « Code incorrect ou expiré », aucun cookie de session sur demo-b » ;
  - **nouveau** : lien de demo-a dont l'hôte est réécrit en demo-b → « lien invalide », pas de session.
  - Tests qui supposaient l'e-mail pour un compte sans droit, à adapter : `03` « compte sans CSE, non autorisé » et `04` « code d'invitation faux, compte existant sans CSE » deviennent « aucun e-mail, même message ». Le refus de `join_org` sur `/bienvenue` reste testé en pgTAP, et en e2e là où il reste atteignable (invitation révoquée entre l'envoi du lien et le clic, si la décision 2 le garde).
- **pgTAP** (`25_invitations.test.sql`) : cas explicites de `can_join` pour la nouvelle règle, même si la fonction ne change pas : membre d'un autre CSE avec le bon domaine **et** une invitation vers ce CSE → non ; membre de ce CSE → oui ; compte existant sans CSE, domaine autorisé → selon la décision 1. La liste fermée des fonctions réservées à `service_role` ne change pas.
- Fin : `npm run lint`, `npm run build`, CI verte.

## 4. Isolation entre CSE et Kollex

- **Isolation** : renforcée (moins d'e-mails, plus de page qui nomme l'autre CSE). Aucune table, droit ni politique RLS modifiés ; aucune migration si la décision 1 est A.
- **Impact Kollex : aucun.** Ni `platform.organizations` ni `platform.memberships` ne changent ; la future migration de Kollex n'est pas concernée.

## 5. Futur multi-CSE (quand `memberships.user_id` ne sera plus unique)

La règle T6d repose sur « un compte = un CSE » à deux endroits : le retour anticipé de `can_join` (« membre d'un autre CSE → non ») et l'état `wrong-org` de `classifySession`. Avec plusieurs CSE par compte, la règle deviendra « membre de CE CSE, ou peut y adhérer », indépendamment des autres adhésions. Il faudra alors retirer ce retour anticipé, revoir `wrong-org` et les tests pgTAP et e2e qui l'affirment. Point à noter dans la future demande « multi-CSE ».

## 6. Décisions de Lucas (05/12/2026)

1. **Compte existant sans CSE, domaine autorisé : on envoie.** La règle « compte inexistant » était trop stricte. L'essentiel : `can_join` et `join_org` disent la même chose, et un compte rattaché à un autre CSE reste refusé. `can_join` est gardée telle quelle, **sans migration**.
2. **Page « autre CSE » supprimée**, ainsi que sa redirection ; `CLAUDE.md` mis à jour. L'encadré de secours (accueil, `/bienvenue`, `/connexion`, pour une session déjà ouverte dans cet état) devient **neutre** : « Ce compte n'a pas accès à ce CSE. », sans nommer l'autre CSE, suivi du bouton de déconnexion locale. `phraseAppartenance` et l'information `myOrg` de l'état `wrong-org` sont retirées : plus rien ne peut afficher le nom de l'autre CSE.
3. **Temps de réponse : plage de 1,5 s à 3 s**, et le plancher de 1,5 s s'applique **aussi quand l'e-mail part**. L'envoi (création du compte si besoin, appel Supabase Auth, SMTP Brevo) est déplacé **après la réponse**, avec `after()` de Next.js : la réponse ne dépend plus que de `record_join_attempt`, `can_join` et de l'attente jusqu'à 1,5 s, que l'e-mail parte ou non. L'e2e compare trois cas sur demo-b : adresse inconnue, membre d'un autre CSE, membre légitime (même URL d'arrivée, même code HTTP, même message, même cookie, tous entre 1,5 et 3 s ; e-mail reçu pour le seul membre légitime).

### Conséquences sur les tests existants
- `05-admin` et `07-modules` utilisaient `sans-cse@hub.test` (sans droit) pour obtenir une session « sans CSE » : il ne reçoit plus d'e-mail. Ils utilisent désormais une adresse unique `@demo-a.test` (domaine autorisé) qui se connecte sans rejoindre : même état « sans CSE ».
- `03-connexion`, « compte sans CSE, non autorisé » et `04-adhesion`, « code d'invitation faux, compte existant sans CSE » : désormais « aucun e-mail, même message ». Le refus de `join_org` sur `/bienvenue` reste prouvé en e2e par `06-collectif` (membre retiré, session déjà ouverte) et en pgTAP.
- Détail assumé : après un code valide utilisé sur le mauvais CSE, la réponse efface les cookies de session tout juste posés, ce qu'un code faux ne fait pas. Seul le titulaire de la boîte, qui détient le code, peut l'observer : rien n'est révélé à un tiers.

## 7. Vérification manuelle (après le code)

1. Connecté à rien, sur `https://demo-b.hub.bressia.fr/connexion`, saisir votre adresse (membre de demo-a) : écran « Si un compte existe… », **aucun e-mail reçu**.
2. Même chose avec une adresse inventée : écran identique.
3. Sur `https://demo-a.hub.bressia.fr/connexion` avec votre adresse : e-mail reçu, connexion OK.
4. Demander un code sur demo-a, puis aller sur demo-b, saisir votre adresse, puis le code reçu : « Code incorrect ou expiré », pas connecté sur demo-b.

## 8. Résultats

- `npm run test:unit`, `npm run lint`, types, `npm run build` : verts en local.
- CI du commit `30d8ec1` (run 47517932554) : verte du premier coup. Lint, types, build ; pgTAP (dont les 4 cas T6d de `can_join`) ; Playwright (dont les 6 tests T6d de `03-connexion` et les tests adaptés de `04`, `05`, `07`).
- Aucune migration, rien à appliquer sur hub-dev : le changement est dans le code de l'application, déployé par Vercel avec main.
