// JARGO : génère la migration du dictionnaire complet des essais
// (supabase/migrations/20261213000013_jargo_dictionnaire.sql). Lancé à la main, jamais au build.
//
// Source : paquet npm « an-array-of-french-words » 2.0.0 (licence MIT), téléchargé à part,
// hors des dépendances du projet :
//   cd /tmp && npm pack an-array-of-french-words@2.0.0 && tar xzf an-array-of-french-words-2.0.0.tgz
//   node scripts/jargo/dictionnaire.mjs /tmp/package/index.json > /tmp/dictionnaire.sql
import { readFileSync } from "node:fs";

const source = process.argv[2];
if (!source) {
  console.error("Usage : node scripts/jargo/dictionnaire.mjs <chemin de index.json>");
  process.exit(1);
}

/** Même règle que la saisie du jeu : sans accents, œ → OE, æ → AE, majuscules. */
const normaliser = (mot) =>
  mot.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/œ/g, "oe").replace(/æ/g, "ae").toUpperCase();

const essais = new Set();
for (const mot of JSON.parse(readFileSync(source, "utf8"))) {
  // Mots simples seulement : ni tiret, ni apostrophe, ni majuscule (noms propres).
  if (!/^[a-zà-ÿœæ]+$/.test(mot)) continue;
  const n = normaliser(mot);
  if (/^[A-Z]{5}$/.test(n)) essais.add(n);
}
const mots = [...essais].sort();
const lignes = [];
for (let i = 0; i < mots.length; i += 14) lignes.push(`  ${mots.slice(i, i + 14).join(" ")}`);

process.stdout.write(`${lignes.join("\n")}\n`);
console.error(`${mots.length} mots`);
