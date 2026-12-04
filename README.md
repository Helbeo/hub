# HUB

Plateforme multi-applications pour CSE (nom de code). Projet de Lucas et Antoine.
Règles du projet : [`CLAUDE.md`](CLAUDE.md). Historique des tâches : [`docs/phases/`](docs/phases/README.md).

## État actuel (T6a — modules par CSE et purges planifiées)

- Next.js 16, React 19, Tailwind 4, shadcn/base-ui, motion.
- Chaque CSE est servi sur `<cse>.<ROOT_DOMAIN>` (en local : `demo-a.localhost:3000`) ; en dev, aussi par `?cse=demo-a`. Le proxy (`src/proxy.ts`) résout le CSE et vérifie qu'il existe : sinon 404 « CSE introuvable » (domaine racine compris), et 503 si la base ne répond pas. Il rafraîchit ensuite la session.
- Connexion sur `<cse>.<domaine>/connexion` : e-mail, puis lien (`/auth/confirmer`, bouton « Me connecter ») ou code à 6 chiffres. Cookie de session limité au sous-domaine. Inscriptions publiques fermées : le serveur crée le compte seulement si l'adresse peut rejoindre le CSE (domaine autorisé, invitation nominative, ou code reçu par le lien `/rejoindre?code=…`). Au plus 20 demandes par heure, par IP et par CSE.
- Premier passage : `/bienvenue` (nom affiché, « Rejoindre <CSE> »).
- Admins du CSE : `/admin/invitations` (lien « Administration » de l'accueil) : liste des invitations, création (code ou nominative, 30 jours par défaut, 90 au plus), lien à copier, révocation confirmée, rappel des domaines autorisés ; codes collectifs (jusqu'à 2000 utilisations, compteur « 37 / 200 », membres qui l'ont utilisé) et leur affiche A4 avec QR (`/admin/invitations/[id]/affiche`) ; `/admin/membres` : liste et « Retirer du CSE » (le compte reste, sans CSE, et ne peut revenir que par une nouvelle invitation nominative ; révocation du code collectif proposée). Tout autre compte ou visiteur : page « introuvable ».
- Modules : catalogue `platform.modules` (pronos, kollex) et modules de chaque CSE (`platform.org_modules`, suspension possible). Accueil : une tuile par module actif. `/pronos` (provisoire) : réservé aux membres d'un CSE qui a le module, sinon « introuvable » (`exigerModule`). Activation et suspension par le serveur seulement : `npm run module:dev -- <sous-domaine> <module> on|off` (hub-dev).
- Purges de nuit (pg_cron, `platform_purge_*`) : essais avant connexion de plus de 24 h, comptes créés par le serveur jamais utilisés depuis 7 jours, journal de plus de 12 mois.
- Seule la connexion par e-mail (lien ou code) est permise : `tests/unit/auth-config.test.ts` fait échouer la CI si `supabase/config.toml` active une autre méthode (liste à garder désactivée sur hub-dev : `docs/supabase-setup.md`).
- Supabase : schéma `platform` (CSE, entités, membres, super-admins, invitations, journal ; RLS et isolation entre CSE ; `get_org_public` lisible avant connexion ; RPC `join_org`, `create_invitation`, `revoke_invitation`, `remove_member` ; `set_org_module` réservée au serveur ; utilisations des codes dans `invitation_uses`) ; `platform_private` (fonctions d'aide RLS et internes, limitation des essais ; non exposé) ; `can_join` et `record_join_attempt` (dans `platform`) réservées au serveur (`src/lib/supabase/admin.ts`, clé secrète) ; `public` vide et fermé à l'API.
- Base locale et CI : CSE `demo-a` (module PRONOS actif) et `demo-b`, avec `membre@demo-x.test` et `admin@demo-x.test`, et `sans-cse@hub.test` ; sur demo-b, une invitation pour `invite@exterieur.test` et les codes `DEMB-2345` (tests) et `DEMB-6789` (`supabase/seed.sql`, jamais envoyé sur hub-dev ; un code ne sert qu'une fois : `npm run db:reset` pour recommencer). E-mails lisibles dans Mailpit : http://127.0.0.1:54324.

## Commandes

| Commande | Rôle |
|---|---|
| `npm run dev` | lance le site en local (http://localhost:3000) |
| `npm run lint` | ESLint + contrôle des schémas exposés |
| `npm run test:unit` | tests unitaires (choix du CSE, cache, filtre des migrations) |
| `npm run build` | tests unitaires, build + contrôle « aucune clé secrète côté navigateur » |
| `npm run test:db` | tests pgTAP sur la base locale (Docker requis) |
| `npm run test:e2e` | tests Playwright sur la base locale (`SUPABASE_ENV=local`) |
| `npm run db:check-dev` | vérifie que la cible est bien hub-dev |
| `npm run db:push:dev` | applique les migrations sur hub-dev (après vérification de la cible ; `-- --dry-run` : essai à blanc) |
| `npm run module:dev -- <cse> <module> on\|off` | active ou suspend un module pour un CSE de hub-dev (après vérification de la cible) |

Configuration : copier `.env.example` en `.env.local` ; voir [`docs/supabase-setup.md`](docs/supabase-setup.md).

## Intégration continue

À chaque envoi sur `main` : lint, types, tests unitaires, build, tests pgTAP et Playwright sur une base Supabase locale jetable (`.github/workflows/ci.yml`). Aucun test ne vise hub-dev ni la prod. Captures des écrans clés : artefact `captures-ecrans` de chaque exécution (GitHub → Actions → exécution → *Artifacts*).
