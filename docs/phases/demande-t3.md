# Demande — T3 : résolution du CSE (03/12/2026)

> Demande de Lucas, enregistrée telle quelle.

Tâche 3 du HUB : résolution du CSE. Lis CLAUDE.md, puis dans Helbeo/kollek (lecture seule) : src/proxy.ts, src/lib/tenant.ts, src/lib/tenant-server.ts, tests/unit/tenant.test.ts, la fonction get_org_public dans les migrations, et le script test:unit de package.json.

1. src/lib/tenant.ts adapté : en-tête interne x-hub-cse, cookie hub_cse, paramètre ?cse=. Production (VERCEL_ENV=production) = sous-domaine uniquement, ?cse= et cookie ignorés et cookie effacé. Aucune ref de projet en dur (Kollex en a une : ne la recopie pas). Pas de connexion par mot de passe ni de bandeau dev dans cette tâche.
2. src/proxy.ts : uniquement la résolution du CSE. L'en-tête interne est toujours supprimé puis recalculé (comme Kollex). Le rafraîchissement de session Supabase viendra en T4.
3. Migration : platform.get_org_public(p_subdomain text) en security definer, search_path '', qui ne renvoie que name, subdomain, branding (jamais settings ni email_domains). EXECUTE pour anon et authenticated. Elle est dans platform car appelée par l'app : documente l'alerte advisor éventuelle comme exception voulue dans plan-t3.md.
4. src/lib/tenant-server.ts : getTenantSubdomain(), getTenantOrg() mis en cache par requête.
5. Page d'accueil : affiche le nom du CSE résolu ; sous-domaine inconnu ou absent → page "CSE introuvable" (statut 404, aucune liste de CSE, aucun indice sur leur existence).
6. supabase/seed.sql pour la base locale et la CI uniquement : CSE demo-a et demo-b. Vérifie que db:push:dev n'envoie jamais le seed.
7. Retire graphql_public des schémas exposés dans config.toml (on n'utilise pas GraphQL) et adapte check-exposed-schemas.
8. Tests : tests unitaires node --test pour tenant.ts (repris de Kollex : hôtes, ports, prod vs dev, ?cse= vide ou invalide, en-tête forgé) branchés dans le build comme Kollex ; pgTAP pour get_org_public (anon obtient name/subdomain/branding et rien d'autre, sous-domaine inconnu = aucune ligne) ; Playwright : demo-a.localhost:3000 affiche demo-a, ?cse=demo-b fonctionne en local, un en-tête x-hub-cse forgé est ignoré, sous-domaine inconnu = 404.

Montre-moi le plan avant de coder. Fin : CI verte, db:push:dev, advisors, procédure de vérification, et rappelle-moi de retirer graphql_public dans Data API sur hub-dev.

## Réponses de Lucas au plan

> Plan validé. Réponses :
>
> 1. 404 : option A. Mets aussi en cache les résultats négatifs (CSE inconnu), 60 s comme les positifs, pour qu'un balayage de sous-domaines ne frappe pas la base à chaque requête. 503 si la base ne répond pas : oui. Teste les trois cas (existe, inconnu, base indisponible) en unitaire en isolant la fonction de vérification.
>
> 2. USAGE pour anon sur platform : oui. Ajoute un test pgTAP qui prouve que anon peut exécuter exactement une fonction de platform (get_org_public) et n'a aucun droit sur aucune table, séquence ou vue de platform, pour que toute ouverture future casse la CI.
>
> 3. Domaine racine sans CSE : 404 pour l'instant, oui. Par contre ne prépare rien pour l'emplacement de la connexion : on décidera en T4 si elle vit sur le domaine racine ou sur le sous-domaine du CSE. Note-le comme décision ouverte dans plan-t3.md.
>
> Lance. Fin : CI verte, db:push:dev (avec l'essai à blanc qui montre que seed.sql n'est pas envoyé), advisors (seule l'alerte 0028 documentée est acceptée), procédure de vérification, rappel graphql_public dans Data API.

En cours de tâche (alerte 0029 découverte à l'advisor) :

> Garder, documenter 0029 : même donnée exposée qu'à anon, donc aucun risque en plus, et ça évite qu'un appel avec le client de session échoue plus tard. Ajoute dans plan-t3.md la règle : 0028/0029 acceptées uniquement pour les fonctions de lecture publique listées nommément (aujourd'hui : get_org_public).
