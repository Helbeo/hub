# E-mail envoyé à la création d'une invitation (10/12/2026)

## Demande
Lucas : « quand j'invite des users ils ne reçoivent plus les mails ». Constat : le HUB n'a jamais envoyé d'e-mail à la création d'une invitation (T5c) ; l'e-mail partait seulement quand la personne saisissait son adresse sur `/connexion`. Décision de Lucas (10/12/2026) : l'e-mail part dès la création.

## Ce qui change
- `src/lib/email-invitation.ts` : `envoyerEmailInvitation(sous-domaine, adresse)`, mêmes règles que `/connexion` : `platform.can_join` d'abord (rien si refus : membre d'un autre CSE, membre retiré…), puis création du compte en attente, puis e-mail de connexion habituel (lien + code, modèle Supabase), le tout après la réponse (`after()`). L'admin voit le même message dans tous les cas : aucune énumération des comptes.
- Appelé par : invitation nominative d'un admin de CSE (`/admin/invitations`), création d'un client et nouvelle invitation du premier admin (`admin.<domaine>`). Le lien mène toujours au sous-domaine du CSE.
- Codes d'invitation et codes collectifs : inchangés (pas d'adresse, rien à envoyer).
- Limite connue : le lien et le code sont valables 15 minutes (`otp_expiry`). Passé ce délai, la personne redemande un e-mail sur la page de connexion de son CSE (indiqué à l'admin).
- Isolation : aucune nouvelle fonction de base, aucun nouvel usage de la clé secrète (`canJoin` et `createPendingAccount` existants). Exception nommée ajoutée dans `tests/unit/adhesion.test.ts`. Kollex : non concerné.

## Tests
- Unitaires : `tests/unit/adhesion.test.ts` (ordre can_join → compte → e-mail, appelants fermés).
- e2e : `05-admin` (l'invité se connecte par le lien de l'e-mail reçu à la création), `17-superadmin` (le premier admin aussi, lien vers le sous-domaine du client).

## Procédure de test manuelle (hub-dev)
1. Sur `https://demo-a.hub.bressia.fr/admin/invitations`, créer une invitation avec une adresse dont tu as la boîte (pas encore membre d'un CSE).
2. Le message indique « Un e-mail de connexion (lien et code, valables 15 minutes) lui est envoyé ».
3. Dans la minute, l'e-mail « Votre lien de connexion » arrive. Le bouton mène à `https://demo-a.hub.bressia.fr/auth/confirmer…`, puis « Me connecter » → page « Bienvenue » → « Rejoindre ».
4. Dans la liste des invitations, la ligne passe à « Utilisée ».
5. Rien reçu : regarder les indésirables, puis Supabase hub-dev → Logs → Auth (ligne `/otp`), et Brevo → Statistiques (envois du jour).
