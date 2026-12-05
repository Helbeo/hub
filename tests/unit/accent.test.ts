// Accent du CSE (T6e) : contraste AA garanti quelle que soit la couleur choisie.
import { test } from "node:test";
import assert from "node:assert/strict";
import { AA, ACCENT_NEUTRE, FONDS, accentCse, contraste, type Theme } from "../../src/lib/accent.ts";

const THEMES: Theme[] = ["sombre", "clair"];
const HEX = /^#[0-9a-f]{6}$/;

/** Échantillon : grille de 16 valeurs par canal (4 096 couleurs), plus les cas connus difficiles. */
function echantillon(): string[] {
  const v = Array.from({ length: 16 }, (_, i) => i * 17);
  const h = (n: number) => n.toString(16).padStart(2, "0");
  const grille = v.flatMap((r) => v.flatMap((g) => v.map((b) => `#${h(r)}${h(g)}${h(b)}`)));
  return [...grille, "#d13c6e", "#7560ff", "#9f5aae", "#2563eb", "#16a34a", "#e9b949", "#808080", ACCENT_NEUTRE];
}

test("contraste : valeurs de référence WCAG", () => {
  assert.equal(contraste("#000000", "#ffffff").toFixed(1), "21.0");
  assert.equal(contraste("#ffffff", "#ffffff"), 1);
});

test("toute couleur de CSE : texte sur bouton, survol, texte et focus sur les fonds ≥ 4,5:1, dans les deux thèmes", () => {
  for (const c of echantillon()) {
    for (const t of THEMES) {
      const a = accentCse(c, t);
      for (const v of Object.values(a)) assert.match(v, HEX, `${c} ${t}`);
      assert.equal(a["--kl-accent"], c);
      assert.ok(["#000000", "#ffffff"].includes(a["--kl-on-accent"]));
      assert.ok(contraste(a["--kl-accent"], a["--kl-on-accent"]) >= AA, `${c} ${t} : texte sur bouton`);
      assert.ok(contraste(a["--kl-accent-hover"], a["--kl-on-accent"]) >= AA, `${c} ${t} : survol`);
      for (const f of FONDS[t]) assert.ok(contraste(a["--kl-accent-text"], f) >= AA, `${c} ${t} : texte sur ${f}`);
      assert.equal(a["--kl-focus"], a["--kl-accent-text"]);
    }
  }
});

test("couleur déjà lisible : gardée telle quelle comme texte (pas de retouche inutile)", () => {
  assert.equal(accentCse("#117a38", "clair")["--kl-accent-text"], "#117a38");
  assert.equal(accentCse(ACCENT_NEUTRE, "clair")["--kl-accent-text"], ACCENT_NEUTRE);
});

test("CSE sans couleur : gris neutre, AA sur les deux thèmes (décision de Lucas)", () => {
  for (const t of THEMES) assert.deepEqual(accentCse(null, t), accentCse(ACCENT_NEUTRE, t));
  // Gris neutre : canaux presque égaux.
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(ACCENT_NEUTRE.slice(i, i + 2), 16));
  assert.ok(Math.max(r, g, b) - Math.min(r, g, b) <= 24);
  // Bouton : texte blanc AA ; texte sur fond clair : AA sans retouche.
  assert.equal(accentCse(null, "sombre")["--kl-on-accent"], "#ffffff");
  for (const f of FONDS.clair) assert.ok(contraste(ACCENT_NEUTRE, f) >= AA);
});

test("format refusé : seule une couleur #rrggbb est acceptée (aucune injection CSS)", () => {
  for (const bad of ["red", "#fff", "#12345g", "#123456; color: red", "url(x)"]) assert.throws(() => accentCse(bad, "sombre"));
});
