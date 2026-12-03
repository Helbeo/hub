# Projet Supabase `hub-dev` (région UE)

Deux projets sont prévus : `hub-dev` (tests, démo) et, plus tard, un projet de production.

**Règle : les tests ne visent jamais hub-dev ni la prod.** Ils tournent dans la CI sur une base locale jetable. Les scripts qui écrivent sur hub-dev (`npm run db:push:dev`) vérifient d'abord la cible (`npm run db:check-dev`) : `SUPABASE_ENV=dev` et identifiant du projet (`SUPABASE_PROJECT_REF`) cohérent avec l'URL et le projet lié par la CLI.

## Valeurs pour `.env.local`

| Variable | Où la trouver |
|---|---|
| `SUPABASE_PROJECT_REF` | adresse du tableau de bord : `supabase.com/dashboard/project/`**`xxxx`** |
| `NEXT_PUBLIC_SUPABASE_URL` | bouton **Connect**, ou **Project Settings → Data API** : `https://xxxx.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | **Project Settings → API Keys** : clé `sb_publishable_…` |
| `SUPABASE_SECRET_KEY` | **Project Settings → API Keys** : clé `sb_secret_…` |

La clé secrète ne va que dans `.env.local` (jamais commité) et dans les variables d'environnement Vercel ; jamais dans une variable `NEXT_PUBLIC_*`, un message ou une capture d'écran. Les jetons dont Claude a besoin sont demandés par formulaire sécurisé.

## Modifications de la base

Toute modification de la base passe par une migration versionnée dans `supabase/migrations/`, appliquée sur hub-dev avec `npm run db:push:dev`. **Jamais de modification manuelle dans l'interface Supabase**, sauf les réglages listés ci-dessous.

## Réglages manuels du tableau de bord

Exceptions assumées à la règle « tout par migration » : ces réglages ne sont pas dans la base et ne peuvent pas être faits par une migration. Chacun est noté ici, avec sa date et la tâche qui l'a introduit. En local et dans la CI, ils sont dans `supabase/config.toml`.

| Réglage | Où | Valeur | Équivalent local | Depuis |
|---|---|---|---|---|
| Schémas exposés par l'API | **Project Settings → Data API → Exposed schemas** (ou **Integrations → Data API → Settings**) | `platform` uniquement : **retirer `public`** (T1) et **`graphql_public`** (T3) | `[api] schemas` | T1, T3 (03/12/2026) |
| Chemin de recherche supplémentaire | même page, **Extra search path** | `extensions` uniquement : **retirer `public`** | `[api] extra_search_path` | T1 (03/12/2026) |

Ne jamais exposer `platform_private` (fonctions d'aide RLS), `public` ni `graphql_public` ; ne pas activer l'extension `pg_graphql` (**Database → Extensions**) : le HUB n'utilise pas GraphQL.

Après chaque modification : **Save**, puis vérifier que l'appel à une table de `public` est refusé (l'API répond « Invalid schema: public »), de même pour `graphql_public`.
