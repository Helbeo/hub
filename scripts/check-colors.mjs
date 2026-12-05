// Contrôle : aucune couleur écrite en dur dans src/ (repris de Kollex, T6e). Les couleurs
// viennent de src/styles/design-tokens.css, via les classes kl-* (src/app/globals.css).
// Refusé : #hex, rgb()/hsl()/oklch()…, classes de la palette Tailwind (amber-300, text-white…).
// Exceptions, nommées et justifiées (docs/phases/plan-t6e.md) :
//   - src/styles/design-tokens.css : la source des valeurs ;
//   - src/lib/theme-colors.ts : valeurs exigées en clair (barre du navigateur, manifeste, pages
//     du proxy), égales aux tokens (tests/unit/design-tokens.test.ts) ;
//   - src/lib/accent.ts : noir et blanc du calcul de contraste, accent neutre, fonds des thèmes
//     (égaux aux tokens, même test) ;
//   - l'affiche à imprimer : fond blanc, texte et QR code noirs, quel que soit le thème.
// Usage : node scripts/check-colors.mjs
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const SRC = join(ROOT, "src");
const ALLOWED = new Set([
  "src/styles/design-tokens.css",
  "src/lib/theme-colors.ts",
  "src/lib/accent.ts",
  "src/app/admin/invitations/[id]/affiche/page.tsx",
]);

const PALETTE = "slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose";
const UTIL = "bg|text|border(?:-[trblxyse])?|ring|ring-offset|from|via|to|fill|stroke|outline|decoration|shadow|accent|caret|divide|placeholder";
const RULES = [
  { name: "couleur hexadécimale", re: /(?<![\w&/-])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])/g },
  { name: "fonction de couleur", re: /\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb)\(/g },
  { name: "classe de la palette Tailwind", re: new RegExp(`(?<![\\w-])(?:${UTIL})-(?:(?:${PALETTE})-\\d{2,3}|white|black)(?![\\w-])`, "g") },
];

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* walk(p);
    else if (/\.(tsx?|css|mjs|js)$/.test(name)) yield p;
  }
}

const problems = [];
for (const file of walk(SRC)) {
  const rel = relative(ROOT, file);
  if (ALLOWED.has(rel)) continue;
  readFileSync(file, "utf8").split("\n").forEach((line, i) => {
    for (const { name, re } of RULES) {
      for (const m of line.matchAll(re)) problems.push(`  ${rel}:${i + 1} ${name} : ${m[0]}`);
    }
  });
}

if (problems.length) {
  console.error(`⛔ Couleurs écrites en dur (utiliser les tokens kl-*, src/styles/design-tokens.css) :\n${problems.join("\n")}`);
  process.exit(1);
}
console.log("✅ Contrôle « couleurs » : aucune couleur écrite en dur dans src/ (hors exceptions nommées).");
