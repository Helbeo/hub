# Demande — P8 : mini-ligues privées entre collègues (07/12/2026)

> Fonction « Salarié » des fonctionnalités cibles de PRONOS : « Mini-ligues privées entre collègues ».
> Lancement validé par Lucas (« oui », transmis par la session de coordination), avec l'exigence : isolation totale entre CSE.

## Choix par défaut proposés, puis ajustés par Lucas

Proposition initiale : tout participant crée une ligue et partage un code d'entrée.

> Lucas (07/12/2026) : « Une ligue est gérée par l'admin du CSE, de son début à sa réinitialisation, il est le seul à avoir la main dessus. »

Carte de décision « Que fait la réinitialisation d'une ligue par l'admin ? » : **Remettre les points à zéro** (et non vider la ligue).

Choix retenus :

1. Une ligue appartient à un concours. Son classement reprend les points du concours (mêmes points, même départage), limités à ses membres.
2. Seul l'admin du CSE crée, nomme, choisit les membres parmi les participants actifs du concours (pas de code à partager), retire, renomme, remet les points à zéro, supprime.
3. Remise à zéro : la ligue ne compte plus que les questions qui se verrouillent après (coup d'envoi ou date limite). Le classement du concours ne change pas, les membres restent.
4. Les salariés voient seulement les ligues dont ils font partie (bloc « Mes ligues » et classement de la ligue). Participants exclus du concours : absents du classement de la ligue.
5. Limites : 200 membres par ligue, 100 ligues par concours.

Travail sur une branche, PR relue par Lucas avant fusion. Migration 17 à coller sur hub-dev après la fusion.
