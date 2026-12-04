# Demande — T5c : administration des invitations (04/12/2026)

> Demande de Lucas, enregistrée telle quelle, puis ses réponses au plan.

Tâche 5c du HUB : administration des invitations. Lis CLAUDE.md, docs/phases/plan-t5a.md et plan-t5b.md.

0. Verrou de sécurité issu de T5b. Le serveur crée les comptes déjà confirmés, donc la seule preuve de possession de l'adresse est l'ouverture de session par lien ou code e-mail.
   - Ajoute à CLAUDE.md (Règles absolues) : « Aucune autre méthode de connexion (mot de passe, anonyme, OAuth, téléphone) ne doit être activée sans revoir join_org et la création de compte par le serveur. »
   - Ajoute un contrôle qui fait échouer la CI si config.toml active autre chose que l'e-mail par code/lien : enable_anonymous_sign_ins, mot de passe, sms, external.*.
   - Ajoute dans docs/supabase-setup.md la liste des fournisseurs qui doivent rester désactivés sur hub-dev.

1. Espace /admin : réservé aux admins du CSE de l'URL (session « ok » et rôle admin). Tout autre cas → 404 (pas de redirection qui révèle la page). La garde est centralisée dans un layout, avec un test qui prouve qu'un membre, un admin d'un autre CSE et un visiteur obtiennent 404.

2. /admin/invitations :
   - liste des invitations du CSE (lecture sous RLS) : type (nominative / code), e-mail ou code, statut (active, utilisée par X, expirée, révoquée), créée par, date ;
   - création : e-mail facultatif, expiration par défaut 30 jours (modifiable, maximum 90), appel à create_invitation ;
   - affichage du lien complet <cse>.<domaine>/rejoindre?code=… avec un bouton « Copier » ; pour une invitation nominative, indiquer à l'admin d'envoyer le lien de connexion du CSE à la personne ;
   - révocation avec confirmation (dialogue sans alert() du navigateur), appel à revoke_invitation ;
   - rappel en lecture seule des domaines e-mail autorisés du CSE (« Les adresses @x peuvent rejoindre sans invitation »), sans modification (ce sera le rôle du super-admin).

3. Accueil : le lien « Administration » mène à /admin/invitations.

4. Tests Playwright :
   - l'admin crée un code, le copie, un nouvel utilisateur rejoint avec, et le statut passe à « utilisée par … » ;
   - l'admin révoque un code, et le lien ne permet plus d'adhérer (même message neutre) ;
   - invitation nominative créée puis utilisée ;
   - 404 pour un membre, un admin d'un autre CSE et un visiteur ;
   - captures 08-admin-invitations et 09-admin-revocation.

Pas de migration attendue. S'il en faut une, explique pourquoi avant. Plan avant de coder. Fin : CI verte, advisors, procédure de vérification.

## Réponses de Lucas au plan

1. Option A : garde dans le layout seulement, pas de contrôle dans le proxy. Je retire mon exigence de vrai 404 pour /admin : connaître l'existence de /admin ne révèle rien, ce qui compte c'est qu'aucun contenu admin ne parte. Adapte les tests Playwright : pour les 4 cas refusés, vérifie que la page affiche « introuvable », qu'elle porte noindex et que la réponse HTML ne contient aucun texte de l'espace admin (ni titres, ni codes, ni noms de membres). Note l'écart dans plan-t5c.md.

2. Option A : 30 jours par défaut et 90 au maximum, contrôlés dans le formulaire et l'action serveur. La base reste sur ses règles de T5a.

3. Codes en clair pour les invitations actives : oui. Pour les invitations utilisées, expirées ou révoquées, affiche seulement les 4 premiers caractères (DEMB-…).

4. Vérification manuelle des fournisseurs sur hub-dev : oui, je m'en charge.

Lance.
