# Briques d'un client : ouvertes par le super-admin, affichées par l'admin

## Demande (Lucas, 21/12/2026)
L'administrateur d'un client doit pouvoir activer ou désactiver les briques de son espace. Choix de Lucas : seulement celles que le super-admin lui a ouvertes. Le super-admin choisit les briques de chaque client depuis sa console, même après la création.

## Ce qui est fait
- **Migration 43** (`20261231000043_briques_client.sql`) :
  - `platform.org_modules.hidden_at` : brique masquée par l'admin, distincte de `disabled_at` (fermée par la plateforme) ;
  - `platform_private.module_enabled` vérifie les deux : la RLS et les fonctions de tous les modules suivent, sans autre changement ;
  - `platform.set_client_modules(sous-domaine, modules)` : super-admin, liste exacte des briques ouvertes ;
  - `platform.set_module_visible(module, visible)` : admin de son CSE, sur une brique ouverte seulement (aucun CSE en paramètre) ;
  - **nouvelles exceptions advisor 0029** (`authenticated`) : ces deux fonctions, ajoutées aux listes fermées de `10_isolation` et `20_org_public` ;
  - journal : `enable_module`, `suspend_module`, `resume_module` (super-admin), `hide_module`, `show_module` (admin).
- **Console** (`admin.<domaine>`) : interrupteurs « Modules ouverts à ce client » dans les détails de chaque client.
- **Espace client** : page `/admin/briques`, lien « Briques » de l'administration.
- Tests : `41_briques.test.sql`, `tests/unit/modules.test.ts`, `tests/e2e/26-briques.spec.ts`.

## Isolation et Kollex
- L'admin n'agit que sur son CSE, déduit de son compte ; aucune écriture directe sur `org_modules`.
- Aucun impact sur la future migration de Kollex (`organizations` et `memberships` inchangées).

## Choix faits sans décision explicite (à confirmer)
- Une brique masquée l'est aussi pour l'admin : il la réaffiche pour en modifier le contenu.
- Le masquage survit à une fermeture puis réouverture par le super-admin.
- Kollex : masquer la brique retire sa tuile ; le site `<cse>.kollex.fr` reste accessible à qui connaît l'adresse. L'ouvrir à un client existant crée aussi son CSE dans la base de Kollex (accord de Lucas du 22/12/2026, règle de CLAUDE.md élargie) : case « Créer aussi son espace dans Kollex », cochée par défaut, et adresse de son admin. Le CSE est créé avant l'enregistrement des modules ; si Kollex refuse, rien n'est enregistré et il suffit de réessayer. Un CSE déjà présent garde ses données. Client dont Kollex était déjà ouvert sans espace : retirer Kollex, enregistrer, puis le rouvrir.

## Procédure de test
1. Console → cliquer sur un client → activer Sondages → « Enregistrer les modules ».
2. Admin de ce client → Administration → « Briques » : Sondages est « Affichée ». Cliquer « Masquer ».
3. Accueil d'un salarié : la tuile Sondages a disparu. « Afficher » la fait revenir avec son contenu.
4. Console : désactiver Sondages et enregistrer. La brique n'est plus dans la page « Briques » de l'admin.
5. Kollex, sur un client qui ne l'a pas : activer Kollex, garder l'interrupteur « Créer aussi son espace dans Kollex », saisir l'adresse de son admin, enregistrer. Le message confirme la création et `<cse>.kollex.fr` s'ouvre.
