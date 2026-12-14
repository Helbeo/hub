# HUB

Plateforme multi-applications pour CSE (nom de code). Projet de Lucas et Antoine.
Règles du projet : [`CLAUDE.md`](CLAUDE.md). Historique des tâches : [`docs/phases/`](docs/phases/README.md).

## État actuel

Résumé du socle ci-dessous ; le détail de chaque brique (Pronos, Jargo, événements, annonce, avantages, idées, sondages, petites annonces, Votre CSE…) est dans son plan, listé dans [`docs/phases/README.md`](docs/phases/README.md).

- Next.js 16, React 19, Tailwind 4, shadcn/base-ui, motion.
- En ligne (dev, base hub-dev, données fictives) : `https://<cse>.hub.bressia.fr` sur Vercel, mise en ligne seulement si la CI est verte (Deployment Checks). Mise en place : [`docs/vercel-setup.md`](docs/vercel-setup.md) et [`docs/supabase-setup.md`](docs/supabase-setup.md). Le build de production échoue si une variable manque ou est mal formée (`scripts/check-server-secrets.mjs`).
- Ouverture d'un client, CSE ou société (création, domaines, modules, premier admin) : espace de la plateforme `admin.<domaine>`, au-dessus de tous les clients (migrations 22 et 23, [`docs/phases/plan-plateforme.md`](docs/phases/plan-plateforme.md)), ou script côté serveur : [`docs/ouvrir-un-cse.md`](docs/ouvrir-un-cse.md). Pour une société, les écrans des salariés disent « entreprise » au lieu de « CSE ». Sur hub-dev : `npm run demo:dev -- --admin-email <adresse>` (demo-a avec PRONOS, demo-b avec 5 membres fictifs, premier admin de demo-a, super-admin après la première connexion).
- Chaque CSE est servi sur `<cse>.<ROOT_DOMAIN>` (en local : `demo-a.localhost:3000`) ; en dev, aussi par `?cse=demo-a`. Le proxy (`src/proxy.ts`) résout le CSE et vérifie qu'il existe : sinon 404 « CSE introuvable » (domaine racine compris), et 503 si la base ne répond pas. Il rafraîchit ensuite la session.
- Connexion sur `<cse>.<domaine>/connexion` : e-mail, puis lien (`/auth/confirmer`, bouton « Me connecter ») ou code à 6 chiffres. Cookie de session limité au sous-domaine. Inscriptions publiques fermées : le serveur crée le compte seulement si l'adresse peut rejoindre le CSE (domaine autorisé, invitation nominative, ou code reçu par le lien `/rejoindre?code=…`). Au plus 20 demandes par heure, par IP et par CSE.
- Premier passage : `/bienvenue` (nom affiché, « Rejoindre <CSE> »).
- Admins du CSE : `/admin/invitations` (lien « Administration » de l'accueil) : liste des invitations, création (code ou nominative, 30 jours par défaut, 90 au plus), lien à copier, révocation confirmée, rappel des domaines autorisés ; codes collectifs (jusqu'à 2000 utilisations, compteur « 37 / 200 », membres qui l'ont utilisé) et leur affiche A4 avec QR (`/admin/invitations/[id]/affiche`) ; `/admin/membres` : liste et « Retirer du CSE » (le compte reste, sans CSE, et ne peut revenir que par une nouvelle invitation nominative ; révocation du code collectif proposée). Tout autre compte ou visiteur : page « introuvable ».
- Modules : catalogue `platform.modules` et modules de chaque CSE (`platform.org_modules`, suspension possible). Applications, une tuile chacune sur l'accueil : kollex (site externe), pronos, jargo, idees, sondages, annonces. Rubriques, sans tuile, dans leur propre section : avantages (« Mes avantages ») et, dans « Votre CSE », elus, reunions, droits (liste et ordre : `src/lib/modules-regles.ts`). Pages de chaque module (`/pronos`, `/jargo`, `/idees`, `/sondages`, `/annonces`, `/avantages`, `/elus`, `/reunions`, `/droits`) : réservées aux membres d'un CSE qui a le module, sinon « introuvable » (`exigerModule`). Activation et suspension par le serveur seulement : `npm run module:dev -- <sous-domaine> <module> on|off` (hub-dev).
- Purges de nuit (pg_cron, `platform_purge_*`) : essais avant connexion de plus de 24 h, comptes créés par le serveur jamais utilisés depuis 7 jours, journal de plus de 12 mois.
- Seule la connexion par e-mail (lien ou code) est permise : `tests/unit/auth-config.test.ts` fait échouer la CI si `supabase/config.toml` active une autre méthode (liste à garder désactivée sur hub-dev : `docs/supabase-setup.md`).
- Supabase : schéma `platform` (CSE, entités, membres, super-admins, invitations, journal ; RLS et isolation entre CSE ; `get_org_public` lisible avant connexion ; RPC `join_org`, `create_invitation`, `revoke_invitation`, `remove_member` ; `set_org_module` réservée au serveur ; utilisations des codes dans `invitation_uses`) ; `platform_private` (fonctions d'aide RLS et internes, limitation des essais ; non exposé) ; `can_join` et `record_join_attempt` (dans `platform`) réservées au serveur (`src/lib/supabase/admin.ts`, clé secrète) ; `public` vide et fermé à l'API.
- Toute lecture des pages filtre sur l'`org_id` du CSE résolu, même si la RLS le ferait déjà (un super-admin voit tous les CSE par la RLS) : `tests/unit/lectures-cse.test.ts`.
- Base locale et CI : CSE `demo-a` (module PRONOS actif) et `demo-b`, avec `membre@demo-x.test` et `admin@demo-x.test`, `super@demo-a.test` (admin de demo-a et super-admin), et `sans-cse@hub.test` ; sur demo-b, une invitation pour `invite@exterieur.test` et les codes `DEMB-2345` (tests) et `DEMB-6789` (`supabase/seed.sql`, jamais envoyé sur hub-dev ; un code ne sert qu'une fois : `npm run db:reset` pour recommencer). E-mails lisibles dans Mailpit : http://127.0.0.1:54324.

## Commandes

| Commande | Rôle |
|---|---|
| `npm run dev` | lance le site en local (http://localhost:3000) |
| `npm run lint` | ESLint + contrôle des schémas exposés + contrôle « aucune couleur écrite en dur » |
| `npm run test:unit` | tests unitaires (`tests/unit/`) |
| `npm run build` | variables de production, tests unitaires, contrôle des couleurs, build + contrôle « aucune clé secrète côté navigateur » |
| `npm run test:db` | tests pgTAP sur la base locale (Docker requis) |
| `npm run test:e2e` | tests Playwright sur la base locale (`SUPABASE_ENV=local`) |
| `npm run db:check-dev` | vérifie que la cible est bien hub-dev |
| `npm run db:push:dev` | applique les migrations sur hub-dev (après vérification de la cible ; `-- --dry-run` : essai à blanc) |
| `npm run module:dev -- <cse> <module> on\|off` | active ou suspend un module pour un CSE de hub-dev (après vérification de la cible) |
| `npm run demo:dev -- --admin-email <adresse>` | crée ou remet en état les CSE de démo de hub-dev, invite le premier admin de demo-a ; relancé après sa première connexion : super-admin (après vérification de la cible) |
| `npm run auth:config:dev` | applique la config Auth de hub-dev (Site URL, adresses de retour, modèle et sujet du lien magique lus dans le dépôt), puis affiche attendu / obtenu (après vérification de la cible ; jeton avec droits `auth_config_*`) |

Configuration : copier `.env.example` en `.env.local` ; voir [`docs/supabase-setup.md`](docs/supabase-setup.md).

## Intégration continue

À chaque envoi sur `main` : lint, types, tests unitaires, build, tests pgTAP et Playwright sur une base Supabase locale jetable (`.github/workflows/ci.yml`). Aucun test ne vise hub-dev ni la prod. Captures des écrans clés : artefact `captures-ecrans` de chaque exécution (GitHub → Actions → exécution → *Artifacts*).
