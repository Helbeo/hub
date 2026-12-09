// Rubrique « Vos élus » (migration 29) : règles du formulaire (mêmes que la base), liens de
// contact sûrs, initiales, ordre du trombinoscope.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  initiales,
  lienEmail,
  lienTelephone,
  parMandat,
  photoDuCse,
  trierCommissions,
  validerCommission,
  validerContact,
  validerElu,
} from "../../src/lib/elus-regles.ts";

const ELU = { nom: "Chloé Durand", mandat: "titulaire", fonction: "", college: "", syndicat: "", poste: "", email: "", telephone: "" };
const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

test("élu : textes nettoyés, vides → null, e-mail en minuscules, espaces du téléphone resserrés", () => {
  const r = validerElu({ ...ELU, nom: "  Chloé Durand ", fonction: " Secrétaire ", email: " Chloe@A.test ", telephone: " 06 12  34 56 78 " });
  assert.deepEqual(r, {
    ok: true,
    valeur: { nom: "Chloé Durand", mandat: "titulaire", fonction: "Secrétaire", college: null, syndicat: null, poste: null, email: "chloe@a.test", telephone: "06 12 34 56 78" },
  });
});

test("élu : refus (mêmes messages que la base)", () => {
  const erreur = (champs: Partial<typeof ELU>) => {
    const r = validerElu({ ...ELU, ...champs });
    return r.ok ? null : r.erreur;
  };
  assert.equal(erreur({ nom: "  " }), "Indiquez le nom de l'élu.");
  assert.equal(erreur({ nom: "x".repeat(81) }), "Le nom ne doit pas dépasser 80 caractères.");
  assert.equal(erreur({ mandat: "president" }), "Choisissez le mandat.");
  assert.equal(erreur({ email: "pas-une-adresse" }), "Adresse e-mail invalide.");
  assert.equal(erreur({ telephone: "appelez-moi" }), "Numéro de téléphone invalide.");
  assert.equal(erreur({ telephone: "+33 6 12 34 56 78" }), null, "format international accepté");
  assert.equal(erreur({ college: "x".repeat(61) }), "Le collège ne doit pas dépasser 60 caractères.");
});

test("commission : membres dédoublonnés, identifiants mal formés ignorés, président parmi les membres", () => {
  assert.deepEqual(validerCommission({ nom: " CSSCT ", description: " Santé\r\n ", membres: [A, A, "pirate", B], president: B }), {
    ok: true,
    valeur: { nom: "CSSCT", description: "Santé", membres: [A, B], president: B },
  });
  assert.deepEqual(validerCommission({ nom: "X", description: "", membres: [A], president: "" }), {
    ok: true,
    valeur: { nom: "X", description: null, membres: [A], president: null },
  });
  const r = validerCommission({ nom: "X", description: "", membres: [A], president: B });
  assert.equal(r.ok ? null : r.erreur, "Le président doit être membre de la commission.");
  const vide = validerCommission({ nom: " ", description: "", membres: [], president: null });
  assert.equal(vide.ok ? null : vide.erreur, "Donnez un nom à la commission.");
});

test("contact du CSE : tout vide accepté (bloc retiré), e-mail contrôlé", () => {
  assert.deepEqual(validerContact({ email: " ", telephone: "", lieu: "", permanences: " " }), {
    ok: true,
    valeur: { email: null, phone: null, location: null, office_hours: null },
  });
  const r = validerContact({ email: "x", telephone: "", lieu: "", permanences: "" });
  assert.equal(r.ok ? null : r.erreur, "Adresse e-mail invalide.");
});

test("liens de contact : mailto et tel seulement pour des valeurs sûres", () => {
  assert.equal(lienEmail("cse@a.test"), "mailto:cse@a.test");
  assert.equal(lienEmail("cse@a.test?bcc=x@y.z"), null, "aucun paramètre glissé dans le mailto");
  assert.equal(lienEmail("javascript:alert(1)"), null);
  assert.equal(lienEmail(null), null);
  assert.equal(lienTelephone("06 12.34 56 78"), "tel:0612345678");
  assert.equal(lienTelephone("+33 6 12 34 56 78"), "tel:+33612345678");
  assert.equal(lienTelephone("javascript:alert(1)"), null);
});

test("initiales : prénom et nom, nom composé, un seul mot", () => {
  assert.equal(initiales("Chloé Durand"), "CD");
  assert.equal(initiales("Jean-Marc de la Tour"), "JT");
  assert.equal(initiales("élodie"), "É");
  assert.equal(initiales("  "), "?");
});

test("trombinoscope : par mandat, élus avec une fonction d'abord, puis par nom (sans tenir compte des accents)", () => {
  const e = (full_name: string, mandate: "titulaire" | "suppleant" | "representant_syndical", office: string | null = null) => ({ full_name, mandate, office });
  const groupes = parMandat([e("Zoé", "titulaire"), e("Émile", "titulaire"), e("Bruno", "titulaire", "Trésorier"), e("Anna", "suppleant")]);
  assert.deepEqual(groupes.map((g) => [g.code, g.elus.map((x) => x.full_name)]), [
    ["titulaire", ["Bruno", "Émile", "Zoé"]],
    ["suppleant", ["Anna"]],
  ]);
  assert.deepEqual(trierCommissions([{ name: "Loisirs" }, { name: "CSSCT" }, { name: "Égalité" }]).map((c) => c.name), ["CSSCT", "Égalité", "Loisirs"]);
});

test("photo : seulement dans le dossier du CSE, nom aléatoire", () => {
  const org = "33333333-3333-4333-8333-333333333333";
  assert.equal(photoDuCse(`${org}/${A}.jpg`, org), true);
  assert.equal(photoDuCse(`${B}/${A}.jpg`, org), false, "autre CSE");
  assert.equal(photoDuCse(`${org}/../${A}.jpg`, org), false);
  assert.equal(photoDuCse(null, org), false);
});
