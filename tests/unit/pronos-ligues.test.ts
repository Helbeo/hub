// Mini-ligues (P8) : règles des formulaires admin et texte de la période comptée.
// La base revérifie tout (65_pronos_ligues.test.sql).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_MEMBRES_LIGUE,
  nomLigue,
  participantsAjoutables,
  participantsCoches,
  periodeLigue,
} from "../../src/lib/pronos-ligues-regles.ts";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

test("nom de ligue : espaces de bord retirés, 1 à 60 caractères", () => {
  assert.deepEqual(nomLigue("  Compta  "), { ok: true, valeur: "Compta" });
  assert.deepEqual(nomLigue("x".repeat(60)), { ok: true, valeur: "x".repeat(60) });
  assert.equal(nomLigue("   ").ok, false);
  assert.equal(nomLigue("x".repeat(61)).ok, false);
  assert.equal(nomLigue(null).ok, false);
});

test("participants cochés : identifiants valides, sans doublon, au moins un", () => {
  assert.deepEqual(participantsCoches([A, B, A, "pas-un-id", 3]), { ok: true, valeur: [A, B] });
  assert.deepEqual(participantsCoches([]), { ok: false, erreur: "Choisissez au moins un participant." });
  assert.deepEqual(participantsCoches(["x"]), { ok: false, erreur: "Choisissez au moins un participant." });
});

test("participants cochés : pas plus que la taille maximale d'une ligue", () => {
  const ids = Array.from({ length: MAX_MEMBRES_LIGUE + 1 }, (_, i) => `${String(i).padStart(8, "0")}-1111-4111-8111-111111111111`);
  assert.equal(participantsCoches(ids).ok, false);
  assert.equal(participantsCoches(ids.slice(0, MAX_MEMBRES_LIGUE)).ok, true);
});

test("participants ajoutables : actifs et pas déjà membres", () => {
  const participants = [
    { id: "p1", user_id: "u1", excluded_at: null },
    { id: "p2", user_id: "u2", excluded_at: "2026-12-01T00:00:00Z" },
    { id: "p3", user_id: null, excluded_at: null },
    { id: "p4", user_id: "u4", excluded_at: null },
  ];
  assert.deepEqual(participantsAjoutables(participants, new Set(["p4"])).map((p) => p.id), ["p1"]);
});

test("période comptée : depuis le début, ou depuis la remise à zéro", () => {
  const date = (iso: string) => `[${iso}]`;
  assert.equal(periodeLigue(null, date), "Points comptés depuis le début du concours.");
  assert.equal(
    periodeLigue("2026-12-07T15:00:00Z", date),
    "Points remis à zéro le [2026-12-07T15:00:00Z] : seules comptent les questions verrouillées depuis.",
  );
});
