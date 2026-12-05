# Demande — T6c : config Auth de hub-dev par script (05/12/2026)

> Demande de Lucas, enregistrée telle quelle.

Bug constaté en dev : l'e-mail de connexion reçu depuis demo-a.hub.bressia.fr utilise le modèle Supabase par défaut (anglais, sans code, lien {{ .ConfirmationURL }} qui consomme le jeton à l'ouverture) et redirige vers localhost:3000.

Cause probable : la config Auth de hub-dev n'a jamais été appliquée (modèle et redirect URLs présents seulement dans supabase/config.toml pour le local).

À faire (demande + plan court avant code, comme d'habitude) :
1. Vérifie dans le code de T4 : quel emailRedirectTo l'app envoie (doit être l'URL du sous-domaine du CSE courant, ex. https://demo-a.hub.bressia.fr/connexion/...), et quel modèle e-mail est prévu dans le dépôt.
2. Crée scripts/auth-config-dev.mjs (+ npm run auth:config:dev), même garde-fou hub-dev que demo-dev, qui applique via la Management API (PATCH /v1/projects/{ref}/config/auth) :
   - site_url : https://hub.bressia.fr
   - uri_allow_list : https://*.hub.bressia.fr/**, http://*.localhost:3000/**, http://localhost:3000/**
   - modèle "magic link" (et "invite"/"confirmation" si utilisés) en français, lu depuis les fichiers du dépôt : lien qui pointe vers {{ .RedirectTo }} avec token_hash={{ .TokenHash }}&type=email (page qui NE consomme rien, connexion au clic sur "Me connecter"), + affichage du code {{ .Token }}. Attention si RedirectTo contient déjà un "?".
   - sujet en français.
3. Le script relit la config après PATCH et affiche un diff attendu/obtenu.
4. Lance-le (NODE_USE_ENV_PROXY=1 dans ta session), puis documente dans docs/supabase-setup.md que ces réglages passent désormais par ce script.
5. Un commit. Dis-moi quand je peux redemander un lien.
