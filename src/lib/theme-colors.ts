// Couleurs exigées en valeur écrite (pas de variable CSS possible), reprise de Kollex (T6e) :
//  - barre du navigateur (viewport.themeColor) et icône installée (manifeste) ;
//  - pages HTML minimales renvoyées par le proxy (404 « CSE introuvable », 503), sans feuille
//    de style ni ressource externe.
// Elles doivent rester égales aux tokens du thème sombre (src/styles/design-tokens.css) :
// vérifié par tests/unit/design-tokens.test.ts. Fichier autorisé par scripts/check-colors.mjs.
export const THEME_COLORS = {
  background: "#10131B", // --kl-bg
  text: "#F2EFE8", // --kl-text
  muted: "#9CA3B4", // --kl-muted
} as const;
