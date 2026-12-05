# Demande — T6d : demande de lien sur un CSE dont l'adresse n'est pas membre (05/12/2026)

> Demande de Lucas, enregistrée telle quelle.

T6d — Demande de lien sur un CSE dont l'adresse n'est pas membre.

Règle décidée : sur <cse>/connexion, un e-mail de connexion n'est envoyé que si l'adresse est déjà membre de CE CSE, ou si elle peut y adhérer (invitation en cours vers ce CSE, ou domaine e-mail autorisé de ce CSE ET compte inexistant). Une adresse membre d'un AUTRE CSE (v1 : un compte = un CSE) ne reçoit rien. Dans tous les cas de refus, réponse identique à celle d'une adresse inconnue (même message, même code HTTP, pas de différence observable), pour ne pas révéler qu'une adresse existe sur la plateforme.

1. Vérifie d'abord dans le code de T4/T5 si ce cas est déjà couvert. Si oui, montre-moi le code et le test e2e qui le prouvent, et on s'arrête là.
2. Sinon : docs/phases/demande-t6d.md puis plan-t6d.md, plan à valider avant le code. Points à couvrir dans le plan :
   - où se fait le contrôle (Server Action côté serveur, avant l'appel à signInWithOtp), via une fonction platform_private ou platform qui ne fuit rien vers le client ;
   - cas de la saisie du code à 6 chiffres sur le mauvais CSE : refus neutre aussi ;
   - pas d'écart de temps de réponse exploitable entre adresse inconnue et adresse d'un autre CSE (au minimum : même chemin de code, pas d'envoi) ;
   - tests : e2e Playwright « membre de demo-a sur demo-b/connexion → aucun e-mail, message neutre », et cas inverse toujours OK ; pgTAP si nouvelle fonction SQL.
3. Impact Kollex : aucun (rappelle-le dans le plan). Impact multi-CSE futur : la règle devra évoluer quand memberships.user_id ne sera plus clé primaire, note-le.
