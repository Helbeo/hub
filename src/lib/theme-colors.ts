// Couleurs exigées en valeur écrite (pas de variable CSS possible), reprise de Kollex (T6e) :
//  - barre du navigateur (viewport.themeColor) et icône installée (manifeste) ;
//  - pages HTML minimales renvoyées par le proxy (404 « CSE introuvable », 503), sans feuille
//    de style ni ressource externe.
// Thème clair « menthe » (D1) : elles doivent rester égales aux tokens --hub-* de
// src/styles/design-tokens.css : vérifié par tests/unit/design-tokens.test.ts.
// Fichier autorisé par scripts/check-colors.mjs.
export const THEME_COLORS = {
  background: "#F4F7F6", // --hub-bg
  surface: "#FFFFFF", // --hub-surface
  line: "#E2E9E6", // --hub-line
  text: "#10131B", // --hub-text
  muted: "#5B6170", // --hub-muted
  mint: "#5FD9AD", // --hub-mint
  mintStrong: "#1FB586", // --hub-mint-strong
} as const;
