// Tokens de la DA (T6e) : couleurs écrites en clair égales aux tokens, accent neutre égal au calcul.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { AA, FONDS, accentCse, contraste } from "../../src/lib/accent.ts";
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
  // Tokens du jeu (K4a) : seulement sur le conteneur du module Kollex, jamais dans le socle.
  const socle = css.slice(0, css.indexOf('[data-module="kollex"] {'));
  assert.ok(!/--kl-(rarity|chip|shadow|glow|radius-card)/.test(socle), "tokens du jeu : sous [data-module=\"kollex\"] seulement");
});

// Kollex (K4a), DA « Écrin clair » : texte or et pastilles de rareté lisibles sur fond clair.
test("Kollex : texte or ≥ 4,5:1, pastilles de rareté ≥ 5:1 (sur blanc et sur leur fond)", () => {
  const debut = css.indexOf('[data-module="kollex"] {');
  assert.ok(debut >= 0);
  const corps = css.slice(debut, css.indexOf("}", debut));
  const v = Object.fromEntries([...corps.matchAll(/(--k[lx]-[a-z0-9-]+):\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], m[2].toLowerCase()]));
  const hub = variables("[data-hub]", "hub");
  for (const fond of ["#ffffff", hub["--hub-bg"], v["--kx-or-doux"], v["--kl-chip-legendary-bg"]]) {
    assert.ok(contraste(v["--kx-or-texte"], fond) >= AA, `or sur ${fond}`);
  }
  assert.ok(contraste(v["--kx-sur-or"], v["--kx-or"]) >= AA, "texte sur or");
  for (const r of ["common", "uncommon", "rare", "epic", "legendary"]) {
    const fg = v[`--kl-chip-${r}-fg`];
    assert.ok(contraste(fg, "#ffffff") >= 5, `${r} sur blanc`);
    assert.ok(contraste(fg, v[`--kl-chip-${r}-bg`]) >= AA, `${r} sur sa pastille`);
  }
});

test("fonds du calcul d'accent = tokens des deux thèmes", () => {
  assert.deepEqual(FONDS.sombre, [sombre["--kl-bg"], sombre["--kl-surface"], sombre["--kl-surface-2"]]);
  assert.deepEqual(FONDS.clair, [clair["--kl-bg"], clair["--kl-surface"], clair["--kl-surface-2"]]);
});

test("couleurs écrites en clair (barre du navigateur, pages du proxy) = tokens du thème clair « menthe » (D1)", () => {
  const hub = variables("[data-hub]", "hub");
  const attendu = {
    background: "--hub-bg", surface: "--hub-surface", line: "--hub-line", text: "--hub-text",
    muted: "--hub-muted", mint: "--hub-mint", mintStrong: "--hub-mint-strong",
  } as const;
  assert.deepEqual(Object.keys(THEME_COLORS).sort(), Object.keys(attendu).sort());
  for (const [cle, token] of Object.entries(attendu)) {
    assert.equal(THEME_COLORS[cle as keyof typeof THEME_COLORS].toLowerCase(), hub[token], cle);
  }
});

test("accent par défaut des tokens = accent neutre calculé, pour chaque thème", () => {
  for (const [theme, valeurs] of [["sombre", sombre], ["clair", clair]] as const) {
    for (const [cle, v] of Object.entries(accentCse(null, theme))) assert.equal(valeurs[cle], v, `${theme} ${cle}`);
  }
});

// Accueil du HUB (D1) : tokens --hub-* (thème clair « menthe ») et charte des applications --mod-*.
function variables(selecteur: string, prefixe: string): Record<string, string> {
  const valeurs: Record<string, string> = {};
  for (let debut = css.indexOf(`${selecteur} {`); debut >= 0; debut = css.indexOf(`${selecteur} {`, debut + 1)) {
    const corps = css.slice(debut, css.indexOf("}", debut));
    for (const m of corps.matchAll(new RegExp(`(--${prefixe}-[a-z0-9-]+):\\s*(#[0-9a-fA-F]{6})`, "g"))) valeurs[m[1]] = m[2].toLowerCase();
  }
  return valeurs;
}

test("accueil du HUB : texte menthe et texte discret lisibles (AA) sur les fonds de l'accueil", () => {
  const hub = variables("[data-hub]", "hub");
  for (const fond of ["--hub-bg", "--hub-surface", "--hub-mint-soft", "--hub-surface-2"]) {
    assert.ok(contraste(hub["--hub-mint-text"], hub[fond]) >= AA, `--hub-mint-text sur ${fond}`);
  }
  for (const texte of ["--hub-text", "--hub-text-2", "--hub-muted"]) {
    for (const fond of ["--hub-bg", "--hub-surface", "--hub-surface-2"]) {
      assert.ok(contraste(hub[texte], hub[fond]) >= AA, `${texte} sur ${fond}`);
    }
  }
});

test("charte des applications : pictogramme lisible (≥ 3:1) sur les deux tons de son icône", () => {
  const mod = variables(":root", "mod");
  for (const code of ["kollex", "pronos", "jargo", "idees", "avantages", "sondages", "annonces", "cse"]) {
    for (const fond of [`--mod-${code}`, `--mod-${code}-2`]) {
      assert.ok(contraste(mod[`--mod-${code}-on`], mod[fond]) >= 3, `${code} : pictogramme sur ${fond}`);
    }
  }
});

test("Sondages : texte orange lisible (AA) sur blanc et sur le fond des barres de résultats", () => {
  const mod = variables(":root", "mod");
  for (const fond of ["#FFFFFF", mod["--mod-sondages-soft"]]) {
    assert.ok(contraste(mod["--mod-sondages-text"], fond) >= AA, `--mod-sondages-text sur ${fond}`);
  }
});

test("Mes avantages : texte turquoise des pastilles lisible (AA) sur blanc et sur l'aplat turquoise", () => {
  const mod = variables(":root", "mod");
  const hub = variables("[data-hub]", "hub");
  for (const fond of [mod["--mod-avantages-soft"], hub["--hub-surface"], hub["--hub-bg"]]) {
    assert.ok(contraste(mod["--mod-avantages-text"], fond) >= AA, `--mod-avantages-text sur ${fond}`);
  }
});

test("Votre CSE (Vos élus) : texte ardoise des pastilles lisible (AA) sur blanc, sur le fond de l'accueil et sur l'aplat ardoise", () => {
  const mod = variables(":root", "mod");
  const hub = variables("[data-hub]", "hub");
  for (const fond of [mod["--mod-cse-soft"], hub["--hub-surface"], hub["--hub-bg"]]) {
    assert.ok(contraste(mod["--mod-cse-text"], fond) >= AA, `--mod-cse-text sur ${fond}`);
  }
});

test("Boîte à idées : bouton « Je soutiens » lisible (AA) avant et après le soutien", () => {
  const mod = variables(":root", "mod");
  const hub = variables("[data-hub]", "hub");
  for (const fond of [mod["--mod-idees-soft"], hub["--hub-surface"]]) {
    assert.ok(contraste(mod["--mod-idees-text"], fond) >= AA, `--mod-idees-text sur ${fond}`);
  }
  assert.ok(contraste(mod["--mod-idees-on"], mod["--mod-idees-2"]) >= AA, "soutien donné : texte sur --mod-idees-2");
});

test("Petites annonces : prix et pastilles vert pomme lisibles (AA) sur blanc, sur le fond du HUB et sur l'aplat", () => {
  const mod = variables(":root", "mod");
  const hub = variables("[data-hub]", "hub");
  for (const fond of [mod["--mod-annonces-soft"], hub["--hub-surface"], hub["--hub-bg"], "#FFFFFF"]) {
    assert.ok(contraste(mod["--mod-annonces-text"], fond) >= AA, `--mod-annonces-text sur ${fond}`);
  }
});

test("écrans clairs du HUB ([data-hub]) : l'accent du CSE calculé pour « clair » reste AA sur les fonds menthe", () => {
  const kl = Object.fromEntries(
    Object.entries(variables("[data-hub]", "kl")).filter(([k]) => ["--kl-bg", "--kl-surface", "--kl-surface-2"].includes(k)),
  );
  assert.equal(Object.keys(kl).length, 3);
  // Teintes et clartés variées, dont les couleurs des CSE de démonstration.
  const couleurs = ["#2563eb", "#16a34a", "#e9b949", "#ffffff", "#ffff00", "#00ffff", "#ff66cc", "#7c3aed", "#10131b", "#5f6673"];
  for (const c of couleurs) {
    const texte = accentCse(c, "clair")["--kl-accent-text"];
    for (const [nom, fond] of Object.entries(kl)) assert.ok(contraste(texte, fond) >= AA, `${c} sur ${nom}`);
  }
});

test("Jargo : lettre lisible sur chaque couleur de case", () => {
  const jg = variables('[data-module="jargo"]', "jg");
  for (const c of ["bien", "mal", "absente"]) assert.ok(contraste(jg[`--jg-on-${c}`], jg[`--jg-${c}`]) >= AA, c);
});

test("Jargo : icône blanche des médailles lisible (≥ 3:1, élément graphique) sur la teinte foncée", () => {
  const jg = variables('[data-module="jargo"]', "jg");
  for (const f of ["exploit", "classement", "serie", "fidelite", "consolation"]) {
    assert.ok(jg[`--jg-badge-${f}`], f);
    assert.ok(contraste(jg["--jg-badge-on"], jg[`--jg-badge-${f}-2`]) >= 3, f);
  }
});
