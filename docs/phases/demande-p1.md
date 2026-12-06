# Demande — P1 : intégrer PRONOS dans le HUB, schéma `pronos` (05/12/2026)

> Demande de Lucas (projet PRONOS), enregistrée telle quelle, avec la consigne de travail transmise par la session de coordination.

« Nous avons fait un HUB fonctionnel dans un autre projet, je souhaite maintenant y intégrer l'appli PRONOS que nous devons développer. »

Première tâche (1 à 2 h) :

1. Cartographier le socle du HUB : tables `platform.*`, mécanisme `org_modules`, conventions de migrations, de tests et de routes.
2. Lister ce qui manque au socle pour PRONOS (à construire dans le socle, pas dans PRONOS).
3. Proposer le modèle de données du schéma `pronos`, puis une première migration SQL versionnée et des tests pgTAP d'isolation, en pull request.
4. Poser les décisions ouvertes au lieu de supposer.

Règles PRONOS (instructions du projet) : schéma `pronos`, routes `/pronos` ; aucune authentification, aucun CSE ni rôle propres à PRONOS (tout vient du socle) ; `org_id` partout, RLS en double verrou, clés étrangères composites, écritures par fonctions `security definer`, tests pgTAP d'isolation ; ne jamais toucher Kollex. Décisions V1 : `knowledge/claude/decisions-brainstorm.md` du projet PRONOS (pas de social, pas de lien Kollex, prono match par match verrouillé au coup d'envoi, questions libres, réponses des autres invisibles jusqu'à la clôture).
