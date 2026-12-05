// Tokens de la DA (T6e) : couleurs écrites en clair égales aux tokens, accent neutre égal au calcul.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FONDS, accentCse } from "../../src/lib/accent.ts";
import { THEME_COLORS } from "../../src/lib/theme-colors.ts";

const css = readFileSync("src/styles/design-tokens.css", "utf8");

function bloc(selecteur: string): Record<string, string> {
  const debut = css.indexOf(`${selecteur} {`);
  assert.ok(debut >= 0, selecteur);
  const corps = css.slice(debut, css.indexOf("}", debut));
  return Object.fromEntries([...corps.matchAll(/(--kl-[a-z0-9-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim().toLowerCase()]));
}
const sombre = bloc(":root");
const clair = { ...sombre, ...bloc('[data-theme="light"]') };

test("noms des tokens : ceux de Kollex (partie SOCLE), sans les tokens du jeu", () => {
  const attendus = [
    "--kl-bg", "--kl-surface", "--kl-surface-2", "--kl-nav", "--kl-line", "--kl-line-strong",
    "--kl-text", "--kl-text-2", "--kl-muted", "--kl-accent", "--kl-accent-hover", "--kl-accent-text",
    "--kl-on-accent", "--kl-focus", "--kl-danger", "--kl-font-display", "--kl-font-body",
    "--kl-radius-control", "--kl-radius-panel", "--kl-radius-pill", "--kl-touch-min", "--kl-button-h-mobile", "--kl-progress-h",
  ];
  assert.deepEqual(Object.keys(sombre).sort(), attendus.sort());
  assert.ok(!/--kl-(rarity|chip|shadow|glow|radius-card)/.test(css), "tokens du jeu : arriveront avec le module Kollex");
});

test("fonds du calcul d'accent = tokens des deux thèmes", () => {
  assert.deepEqual(FONDS.sombre, [sombre["--kl-bg"], sombre["--kl-surface"], sombre["--kl-surface-2"]]);
  assert.deepEqual(FONDS.clair, [clair["--kl-bg"], clair["--kl-surface"], clair["--kl-surface-2"]]);
});

test("couleurs écrites en clair (barre du navigateur, pages du proxy) = tokens du thème sombre", () => {
  assert.equal(THEME_COLORS.background.toLowerCase(), sombre["--kl-bg"]);
  assert.equal(THEME_COLORS.text.toLowerCase(), sombre["--kl-text"]);
  assert.equal(THEME_COLORS.muted.toLowerCase(), sombre["--kl-muted"]);
});

test("accent par défaut des tokens = accent neutre calculé, pour chaque thème", () => {
  for (const [theme, valeurs] of [["sombre", sombre], ["clair", clair]] as const) {
    for (const [cle, v] of Object.entries(accentCse(null, theme))) assert.equal(valeurs[cle], v, `${theme} ${cle}`);
  }
});
