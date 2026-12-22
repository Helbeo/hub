# Plan K6 — Branchements de Kollex

Statut : **en relecture (22/12/2026)**. Rien sur hub-dev avant fusion.

Demande : « lance » de Lucas du 22/12/2026 (étape K6 du plan d'ensemble https://claude.ai/artifact/9t2N545tsaWBhJt5YHgVd8).

## 1. Contenu

- **Collection de base à l'activation** (migration 44) : un déclencheur sur `platform.org_modules` crée la « Collection de base » du CSE quand Kollex devient actif (ligne ajoutée ou réactivée), si elle manque. Suspendre ou masquer ne supprime rien ; réactiver ne recrée rien. Rattrapage : les CSE où Kollex est déjà actif reçoivent la leur. Fonction interne `kollex_private.creer_collection_de_base()`, non appelable par l'API.
- **Tuile interne** : Kollex devient une application du HUB comme les autres (`MODULES_DISPONIBLES`, en premier). Sa tuile ouvre `/kollex` dans le même onglet. Fin des modules « externes » et « en préparation » (`MODULES_EXTERNES`, `MODULES_EN_PREPARATION`, `lienExterne`).
- **Suppression d'un client** : rien à faire, les données Kollex partent déjà par la cascade depuis `platform.organizations` (K1).

## 2. Écart avec le plan d'ensemble

- **Pont `KOLLEX_SECRET_KEY` gardé jusqu'à K8** (décision de Lucas du 22/12/2026, carte de décision) : il avait été élargi le matin même (PR 57). La console crée et supprime donc encore le CSE sur kollex.fr ; son adresse vient maintenant de `DOMAINE_KOLLEX_FR` (`src/lib/kollex-regles.ts`). Retrait du pont et de la règle « Kollex en lecture seule » de CLAUDE.md : avec la fermeture de kollex.fr (K8).
- Seed local : la collection de base de demo-a vient du déclencheur (plus d'insertion à la main). Tests pgTAP : les fixtures remplacent la collection créée par une collection à identifiant connu.

## 3. Sur hub-dev après fusion

Migration 44 à appliquer. Le rattrapage ne change rien sur demo-a (collection déjà créée à la main le 22/12) ; il en crée une pour tout autre CSE où Kollex est actif.

## 4. Tests

- pgTAP `94_kollex_admin` : création à l'activation, nom, suspension, réactivation (même collection), masquer/afficher, autre CSE sans Kollex, fonction non appelable par l'API.
- Unitaires `modules.test.ts` : Kollex en première tuile vers `/kollex`, suspendu ou masqué sans tuile, plus de lien externe.
- Playwright `07-modules` : la tuile Kollex mène à `/kollex` dans le même onglet.
