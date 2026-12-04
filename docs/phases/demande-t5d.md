# Demande — T5d : codes collectifs, affiche QR et retrait d'un membre (04/12/2026)

> Demande de Lucas, enregistrée telle quelle, puis ses réponses au plan.

Tâche 5d du HUB : code d'invitation à usages multiples et affiche QR, pour les salariés sans adresse e-mail professionnelle (production, terrain). Lis CLAUDE.md, docs/phases/plan-t5a.md à plan-t5c.md.

Principe : le code à usage unique reste le cas par défaut (compatibilité Kollex : un code Kollex = max_uses 1). L'admin peut créer un code « collectif » à afficher.

1. Migration :
   - platform.invitations : ajoute max_uses (integer not null default 1, entre 1 et 2000). Pour un code collectif, l'expiration est obligatoire.
   - platform.invitation_uses (invitation_id, org_id, user_id, used_at) : une ligne par adhésion, FK composites, RLS lecture admins de son CSE seulement, aucune écriture directe. Pour max_uses = 1, garde aussi used_at/used_by comme aujourd'hui.
   - join_right / can_join / join_org : un code est valide si non révoqué, non expiré et nombre d'utilisations < max_uses. Incrément sûr en cas d'adhésions simultanées (verrou de ligne) ; teste deux adhésions concurrentes sur la dernière place.
   - create_invitation : paramètre p_max_uses (défaut 1), refusé avec un e-mail nominatif si > 1.
   - platform.remove_member(p_user_id uuid) : admin de son CSE uniquement ; ne peut retirer ni lui-même ni le dernier admin ; supprime la membership (le compte auth reste, il devient « sans CSE ») ; journalisé dans audit_log (identifiants seulement). Ajoute-la à la liste nommée des exceptions advisor.
   - Note les écarts avec Kollex dans plan-t5d.md.

2. Admin :
   - formulaire de création : choix « Code individuel » / « Code collectif (affichage) » ; pour un code collectif, nombre maximal d'utilisations (défaut 200) et expiration obligatoire (90 jours maximum) ;
   - liste : « 37 / 200 utilisations », et pour un code collectif la liste des membres qui l'ont utilisé (nom affiché, date) ;
   - page /admin/membres : liste des membres du CSE (nom, rôle, date d'arrivée, code utilisé s'il y en a un), bouton « Retirer du CSE » avec confirmation (Dialog) ;
   - affiche imprimable /admin/invitations/[id]/affiche : format A4, nom du CSE, QR code du lien /rejoindre?code=…, le code en clair, 3 étapes simples (« Scannez, saisissez votre e-mail perso ou pro, entrez le code reçu »), mention de la date d'expiration, et bouton « Imprimer » (window.print, styles @media print). QR généré côté serveur, en SVG, avec une bibliothèque légère et maintenue : justifie le choix dans le plan.

3. Tests :
   - pgTAP : usages multiples jusqu'à la limite puis refus ; concurrence sur la dernière place ; un code collectif expiré ou révoqué est refusé ; remove_member (droits, dernier admin, soi-même, autre CSE) ; isolation de invitation_uses ; liste nommée des exceptions advisor.
   - Playwright : création d'un code collectif, 2 adhésions, compteur « 2 / … », retrait d'un membre qui retombe en « sans CSE » à sa prochaine visite ; captures 10-affiche-qr, 11-admin-membres.

Plan avant de coder. Fin : CI verte, db:push:dev, advisors, procédure de vérification.

## Réponses de Lucas au plan

Plan validé. Réponses :

1. Option B, retrait avec blocage. En plus : quand l'admin retire un membre qui a rejoint par un code collectif encore actif, la fenêtre de confirmation propose une case « Révoquer aussi le code XXXX-… (il faudra réimprimer l'affiche) ». Le blocage est lié au compte : un intrus peut revenir avec une autre adresse, la révocation est la vraie parade. Écris-le dans plan-t5d.md. Le blocage est journalisé (identifiants seulement), et la levée par invitation nominative aussi.

2. Option A : la place reste prise, la ligne est gardée avec user_id à null (« ancien membre »).

3. Oui, un admin peut retirer un autre admin, avec les gardes « pas soi-même » et « pas le dernier admin ».

4. Oui, 90 jours dans l'application seulement, la base reste à 1 an.

5. Risque accepté. Affiche-le dans le formulaire de création d'un code collectif, en une phrase : « Toute personne qui voit ce code pourra rejoindre votre CSE. Limitez le nombre d'utilisations et la durée, et surveillez la liste des membres qui l'ont utilisé. »

Lance.
