// Petites annonces (migration 29) : import d'une annonce depuis son lien
// (src/lib/annonces-import-regles.ts) : adresses acceptées, adresses IP interdites (SSRF),
// lecture des pages Leboncoin, Vinted et autres, repli quand la page est bloquée.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  adresseInterdite,
  analyserLien,
  decoderEntites,
  extraireAnnonce,
  pageBloquee,
  prixDepuisPage,
  siteDe,
  titreDepuisLien,
} from "../../src/lib/annonces-import-regles.ts";

test("lien collé : http(s) d'un site public seulement", () => {
  const ok = analyserLien("  https://www.leboncoin.fr/ad/ameublement/2871234567#photos ");
  assert.ok(ok.ok);
  assert.equal(ok.valeur.url.toString(), "https://www.leboncoin.fr/ad/ameublement/2871234567");
  assert.equal(ok.valeur.site, "leboncoin");
  const vinted = analyserLien("https://www.vinted.fr/items/4321-veste");
  assert.ok(vinted.ok && vinted.valeur.site === "vinted");
  const autre = analyserLien("http://exemple.com/annonce");
  assert.ok(autre.ok && autre.valeur.site === "autre");
  for (const mauvais of [
    "", "pas un lien", "ftp://exemple.com/a", "file:///etc/passwd", "javascript:alert(1)",
    "https://user:mdp@exemple.com/", "https://exemple.com:8080/", "http://localhost/", "http://localhost:3000/",
    "http://127.0.0.1/", "http://169.254.169.254/latest/meta-data/", "http://[::1]/", "http://10.0.0.1/",
    "http://intranet/", "http://imprimante.local/", "http://x.internal/", "http://2130706433/", "https://" + "a".repeat(500) + ".fr",
  ]) {
    assert.equal(analyserLien(mauvais).ok, false, mauvais);
  }
});

test("sites reconnus", () => {
  assert.equal(siteDe("www.leboncoin.fr"), "leboncoin");
  assert.equal(siteDe("leboncoin.fr"), "leboncoin");
  assert.equal(siteDe("www.vinted.fr"), "vinted");
  assert.equal(siteDe("www.vinted.be"), "vinted");
  assert.equal(siteDe("leboncoin.fr.pirate.com"), "autre");
  assert.equal(siteDe("fauxleboncoin.fr"), "autre");
});

test("adresses IP : seules les adresses publiques d'Internet sont jointes", () => {
  for (const interdite of [
    "0.0.0.0", "10.1.2.3", "127.0.0.1", "169.254.169.254", "172.16.0.1", "172.31.255.255", "192.168.1.1",
    "100.64.0.1", "192.0.0.1", "198.18.0.1", "224.0.0.1", "255.255.255.255",
    "::", "::1", "fc00::1", "fd12:3456::1", "fe80::1", "ff02::1", "::ffff:127.0.0.1", "::ffff:10.0.0.1", "::ffff:7f00:1",
    "64:ff9b::7f00:1", "pas-une-ip", "",
  ]) {
    assert.equal(adresseInterdite(interdite), true, interdite);
  }
  for (const publique of ["8.8.8.8", "151.101.1.140", "172.15.0.1", "172.32.0.1", "2a00:1450:4007:80f::200e", "2606:4700::6810:84e5"]) {
    assert.equal(adresseInterdite(publique), false, publique);
  }
});

test("page anti-robots détectée (DataDome, Cloudflare, refus)", () => {
  assert.ok(pageBloquee(403, "<html></html>"));
  assert.ok(pageBloquee(429, ""));
  assert.ok(pageBloquee(200, '<script src="https://ct.captcha-delivery.com/c.js"></script>'));
  assert.ok(pageBloquee(200, "<title>Just a moment...</title>"));
  assert.ok(!pageBloquee(200, "<title>Vélo</title>"));
});

test("Leboncoin : données de l'annonce dans __NEXT_DATA__", () => {
  const ad = {
    subject: "Vélo de ville &amp; panier",
    body: "Très bon état.\nPneus neufs.",
    price: [120],
    images: { urls_large: ["https://img.leboncoin.fr/api/v1/lbcpb1/images/aa.jpg?rule=ad-large", "https://img.leboncoin.fr/b.jpg"], urls: ["https://img.leboncoin.fr/a-small.jpg"] },
  };
  const html = `<html><head><title>Vélo de ville - Vélos | Leboncoin</title>
    <meta property="og:title" content="Autre titre"/></head>
    <body><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { ad } } })}</script></body></html>`;
  const a = extraireAnnonce(html, new URL("https://www.leboncoin.fr/ad/velos/123"));
  assert.equal(a.titre, "Vélo de ville & panier");
  assert.equal(a.description, "Très bon état.\nPneus neufs.");
  assert.equal(a.prixCentimes, 12000);
  assert.deepEqual(a.photos, [
    "https://img.leboncoin.fr/api/v1/lbcpb1/images/aa.jpg?rule=ad-large",
    "https://img.leboncoin.fr/b.jpg",
    "https://img.leboncoin.fr/a-small.jpg",
  ]);
});

test("Vinted et autres sites : JSON-LD « Product », puis Open Graph", () => {
  const jsonld = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "BreadcrumbList" },
      { "@type": "Product", name: "Veste en jean Levi&#39;s", description: "Taille M, portée deux fois.", image: ["https://images1.vinted.net/t/1.jpeg", { url: "/t/2.jpeg" }], offers: { "@type": "Offer", price: "25.00", priceCurrency: "EUR" } },
    ],
  };
  const html = `<head><script type="application/ld+json">${JSON.stringify(jsonld)}</script>
    <meta property="og:image" content="https://images1.vinted.net/t/1.jpeg"></head>`;
  const a = extraireAnnonce(html, new URL("https://www.vinted.fr/items/123-veste"));
  assert.equal(a.titre, "Veste en jean Levi's");
  assert.equal(a.description, "Taille M, portée deux fois.");
  assert.equal(a.prixCentimes, 2500);
  assert.deepEqual(a.photos, ["https://images1.vinted.net/t/1.jpeg", "https://www.vinted.fr/t/2.jpeg"], "adresses relatives résolues, sans doublon");

  const og = `<html><head><title>Table basse | Vinted</title>
    <meta content="Table basse en chêne | Vinted" property="og:title">
    <meta name="description" content="Description de secours">
    <meta property="og:description" content="Chêne massif, 120 x 60 cm.">
    <meta property="product:price:amount" content="80,00">
    <meta property="og:image" content="https://cdn.exemple.com/1.jpg">
    <meta property="og:image" content="javascript:alert(1)">
    <meta property="og:image" content="https://cdn.exemple.com/2.jpg"></head></html>`;
  const b = extraireAnnonce(og, new URL("https://www.exemple.com/annonce/1"));
  assert.equal(b.titre, "Table basse en chêne", "nom du site retiré du titre");
  assert.equal(b.description, "Chêne massif, 120 x 60 cm.");
  assert.equal(b.prixCentimes, 8000);
  assert.deepEqual(b.photos, ["https://cdn.exemple.com/1.jpg", "https://cdn.exemple.com/2.jpg"], "image non http(s) écartée");
});

test("page sans données : titre de la page seulement ; photos plafonnées à 8", () => {
  const a = extraireAnnonce("<title> Ma lampe &eacute;l&eacute;gante </title>", new URL("https://exemple.com/"));
  assert.deepEqual(a, { titre: "Ma lampe élégante", description: null, prixCentimes: null, photos: [] });
  const images = Array.from({ length: 12 }, (_, i) => `<meta property="og:image" content="https://cdn.exemple.com/${i}.jpg">`).join("");
  assert.equal(extraireAnnonce(images, new URL("https://exemple.com/")).photos.length, 8);
  const long = extraireAnnonce(`<meta property="og:title" content="${"x".repeat(300)}">`, new URL("https://exemple.com/"));
  assert.ok(long.titre && long.titre.length <= 100);
  assert.equal(extraireAnnonce("<script>{pas du json</script>", new URL("https://exemple.com/")).titre, null);
});

test("prix lu dans une page", () => {
  assert.equal(prixDepuisPage(25), 2500);
  assert.equal(prixDepuisPage("25.5"), 2550);
  assert.equal(prixDepuisPage("12,00 €"), 1200);
  assert.equal(prixDepuisPage([40]), 4000);
  assert.equal(prixDepuisPage("gratuit"), null);
  assert.equal(prixDepuisPage(-3), null);
  assert.equal(prixDepuisPage(1e9), null);
});

test("titre deviné d'après le lien quand la page est bloquée", () => {
  assert.equal(titreDepuisLien(new URL("https://www.vinted.fr/items/4321987-veste-en-jean-levis")), "Veste en jean levis");
  assert.equal(titreDepuisLien(new URL("https://www.vinted.fr/items/4321987-veste-en-jean-levis?referrer=catalog")), "Veste en jean levis");
  assert.equal(titreDepuisLien(new URL("https://www.leboncoin.fr/ad/ameublement/2871234567")), null);
  assert.equal(titreDepuisLien(new URL("https://exemple.com/")), null);
  assert.equal(titreDepuisLien(new URL("https://exemple.com/annonces/table-basse-chene.html")), "Table basse chene");
});

test("entités HTML", () => {
  assert.equal(decoderEntites("L&#39;&eacute;t&eacute; &amp; l&#x27;hiver &hellip;"), "L'été & l'hiver …");
  assert.equal(decoderEntites("&inconnue; &#0;"), "&inconnue; &#0;");
});
