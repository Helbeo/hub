# Plan — T6c : config Auth de hub-dev par script

> Réponse à `docs/phases/demande-t6c.md`.

## Statut : code terminé ; application sur hub-dev bloquée par les droits du jeton (voir 4)

## 1. Constats (code de T4)

- **Adresse de retour envoyée par l'app** : `sendLoginEmail` (`src/lib/supabase/otp.ts`) passe `emailRedirectTo(origin)` (`src/lib/auth-rules.ts`), soit `https://<cse>.hub.bressia.fr/auth/confirmer` : l'origine du sous-domaine du CSE courant, chemin `/auth/confirmer` (et non `/connexion/…`). Jamais de paramètre ni d'ancre (refusés, testé). C'est cette page qui affiche « Me connecter » ; le clic (Server Action) appelle `verifyOtp`.
- **Modèle prévu** : `supabase/templates/connexion.html`, sujet « Votre lien de connexion » (`supabase/config.toml`, `[auth.email.template.magic_link]`). Un seul lien, `{{ .RedirectTo }}?token_hash={{ .TokenHash }}&amp;type=email`, et le code `{{ .Token }}`. Seul le modèle « Magic Link » sert : les comptes sont créés confirmés par le serveur (T5b), aucune invitation Supabase n'est envoyée (les invitations du HUB sont des codes).
- **Cause confirmée** : sur hub-dev, ces réglages étaient à saisir à la main (docs/supabase-setup.md) et ne l'ont pas été. Sans adresse de retour autorisée, Supabase la remplace par la *Site URL* (`localhost:3000` par défaut) ; sans modèle, il envoie le sien.
- **« ? » dans RedirectTo** : impossible. `emailRedirectTo()` refuse toute origine avec chemin, paramètre ou ancre, et la *Site URL* de repli (`https://hub.bressia.fr`) n'en a pas. Le modèle garde donc `?token_hash=` ; le script refuse un modèle qui n'a pas exactement ce lien.
- **`http://localhost:3000/**`** : ajouté à la demande de Lucas (mode `?cse=` en dev). La doc T6b disait « exactement deux lignes » : mise à jour.

## 2. Réalisation

- `scripts/lib/auth-config.mjs` : config attendue construite depuis le dépôt (sujet et chemin du modèle lus dans `config.toml`), contrôle du modèle (lien exact, code présent, ni `ConfirmationURL` ni `SiteURL`), calcul des écarts (liste d'adresses comparée sans ordre).
- `scripts/auth-config-dev.mjs` (`npm run auth:config:dev`) : garde-fou `assertDevTarget` (comme `demo:dev`), `PATCH /config/auth` avec `site_url`, `uri_allow_list`, `mailer_subjects_magic_link`, `mailer_templates_magic_link_content`, puis `GET` et affichage attendu / obtenu. Vérifie aussi, sans les modifier, les réglages manuels (inscriptions fermées, e-mail actif, code de 6 chiffres valable 900 s, téléphone, anonyme et liaison manuelle désactivés, aucun autre fournisseur). Code de sortie 1 au moindre écart.
- `scripts/lib/management-api.mjs` : `managementRequest(ref)` générique ; `managementQuery` s'appuie dessus (comportement inchangé).
- Tests : `tests/unit/auth-config-dev.test.ts` ; `auth-rules.test.ts` ne compare plus la copie du modèle dans la doc (supprimée : le script lit le fichier).
- Doc : `docs/supabase-setup.md` (ces réglages passent par le script), `README.md`.

**Isolation entre CSE** : inchangée (aucun changement de base ni de code applicatif). `*` ne couvre qu'un niveau de sous-domaine. **Impact Kollex** : aucun.

## 3. Tests

- `npm run test:unit`, `npm run lint`, `npm run build` : verts.

## 4. Application sur hub-dev

Lancé le 05/12/2026 avec `NODE_USE_ENV_PROXY=1` (jeton injecté par le proxy de la session) : garde-fou passé, puis refus de Supabase, rien n'a été modifié :

```
HTTP 403 : {"message":"Missing required permission(s): auth_config_write, project_admin_write","error":{"missing_permissions":["auth_config_write","project_admin_write"]}}
```

La lecture (`GET /config/auth`) répond de même `auth_config_read` manquant. Le jeton de l'environnement suffit pour l'API SQL (`demo:dev`) mais pas pour la config Auth. Décision de Lucas attendue : élargir les droits du jeton, ou lancer le script lui-même avec son propre jeton.

## 5. Vérification manuelle (une fois le script passé)

1. Le script affiche « ✅ tous conformes. ».
2. Sur `https://demo-a.hub.bressia.fr/connexion`, demander un lien.
3. L'e-mail a pour sujet « Votre lien de connexion », est en français et contient un code à 6 chiffres.
4. Le bouton mène à `https://demo-a.hub.bressia.fr/auth/confirmer?token_hash=…&type=email`, qui affiche « Me connecter » sans connecter ; le clic connecte.
5. Le code saisi sur `/connexion` connecte aussi (avec un nouvel e-mail : un lien ou un code ne sert qu'une fois).
