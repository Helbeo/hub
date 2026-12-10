// Petites annonces (migration 29) : import d'une annonce depuis son lien (Leboncoin, Vinted
// ou autre). Règles pures (sans réseau, sans Next.js), testées par
// tests/unit/annonces-import.test.ts. La lecture de la page se fait dans
// src/lib/annonces-web.ts, côté serveur, avec ces contrôles.
//
// Ordre de lecture d'une page : données de l'annonce propres à Leboncoin (__NEXT_DATA__),
// puis données structurées (JSON-LD « Product »), puis balises Open Graph, puis titre de la
// page. Si la page n'a pas pu être lue (site qui bloque les robots), on garde au moins le
// lien et, quand l'adresse le contient, un titre (Vinted : /items/123-veste-en-jean).
import { PHOTOS_MAX, TITRE_MAX, DESCRIPTION_MAX, PRIX_MAX_CENTIMES, LIEN_MAX } from "./annonces-regles.ts";

export type Site = "leboncoin" | "vinted" | "autre";
export const NOMS_SITES: Record<Site, string> = { leboncoin: "Leboncoin", vinted: "Vinted", autre: "ce site" };

type Resultat<T> = { ok: true; valeur: T } | { ok: false; erreur: string };

// -----------------------------------------------------------------------------
// Adresse saisie et adresses joignables (protection SSRF)
// -----------------------------------------------------------------------------

/** Site d'une adresse (domaine et sous-domaines). */
export function siteDe(hote: string): Site {
  const h = hote.toLowerCase().replace(/\.$/, "");
  const de = (d: string) => h === d || h.endsWith(`.${d}`);
  if (de("leboncoin.fr")) return "leboncoin";
  if (["vinted.fr", "vinted.com", "vinted.be", "vinted.es", "vinted.it", "vinted.de", "vinted.nl", "vinted.lu"].some(de)) return "vinted";
  return "autre";
}

/**
 * Lien collé par le membre → adresse à lire. Refus : autre protocole que http(s),
 * identifiants dans l'adresse, port autre que 80 ou 443, adresse IP ou nom sans domaine
 * (localhost, machines internes). Les adresses IP réelles sont vérifiées à la connexion.
 */
export function analyserLien(saisie: unknown): Resultat<{ url: URL; site: Site }> {
  const brut = typeof saisie === "string" ? saisie.trim() : "";
  const refus = { ok: false as const, erreur: "Collez le lien complet de l'annonce (il commence par https://)." };
  if (brut === "" || brut.length > LIEN_MAX) return refus;
  let url: URL;
  try {
    url = new URL(brut);
  } catch {
    return refus;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return refus;
  if (url.username || url.password) return refus;
  if (url.port !== "" && url.port !== "80" && url.port !== "443") return refus;
  const hote = url.hostname.toLowerCase();
  if (hote.startsWith("[") || /^[\d.]+$/.test(hote) || !hote.includes(".") || hote.endsWith(".local") || hote.endsWith(".internal") || hote === "localhost" || hote.endsWith(".localhost")) {
    return { ok: false, erreur: "Ce lien ne peut pas être lu. Collez le lien d'une annonce en ligne." };
  }
  url.hash = "";
  return { ok: true, valeur: { url, site: siteDe(hote) } };
}

const octetsIpv4 = (ip: string) => {
  const p = ip.split(".");
  if (p.length !== 4 || p.some((x) => !/^\d{1,3}$/.test(x) || Number(x) > 255)) return null;
  return p.map(Number);
};

/**
 * Vrai si l'adresse IP n'est pas une adresse publique d'Internet : boucle locale, réseau
 * privé, lien local (dont 169.254.169.254, métadonnées des hébergeurs), partagée, réservée,
 * multidiffusion… On ne se connecte jamais à ces adresses.
 */
export function adresseInterdite(ip: string): boolean {
  const v4 = octetsIpv4(ip);
  if (v4) {
    const [a, b] = v4;
    return (
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0 && (v4[2] === 0 || v4[2] === 2)) ||
      (a === 198 && (b === 18 || b === 19)) ||
      (a === 198 && b === 51 && v4[2] === 100) ||
      (a === 203 && b === 0 && v4[2] === 113)
    );
  }
  const v6 = ip.toLowerCase().replace(/^\[|\]$/g, "");
  if (!v6.includes(":")) return true; // ni IPv4 ni IPv6 : refusée
  const mappee = v6.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mappee) return adresseInterdite(mappee[1]);
  if (v6 === "::" || v6 === "::1") return true;
  const premier = parseInt(v6.split(":")[0] || "0", 16);
  return (
    (premier & 0xfe00) === 0xfc00 || // fc00::/7 adresses locales uniques
    (premier & 0xffc0) === 0xfe80 || // fe80::/10 lien local
    (premier & 0xff00) === 0xff00 || // ff00::/8 multidiffusion
    v6.startsWith("64:ff9b:") || // NAT64
    v6.startsWith("2001:db8:") || // documentation
    v6.startsWith("::") // autres adresses compatibles IPv4 ou réservées
  );
}

/** Page de vérification anti-robots (DataDome, Cloudflare…) plutôt que l'annonce. */
export function pageBloquee(statut: number, html: string): boolean {
  if (statut === 401 || statut === 403 || statut === 429 || statut === 503) return true;
  return /captcha-delivery\.com|geo\.captcha|cf-chl-|challenge-platform|<title>\s*Just a moment/i.test(html.slice(0, 20000));
}

// -----------------------------------------------------------------------------
// Lecture d'une page d'annonce
// -----------------------------------------------------------------------------

export type AnnonceImportee = {
  titre: string | null;
  description: string | null;
  prixCentimes: number | null;
  /** Adresses absolues (http ou https) des photos, sans doublon, 8 au plus. */
  photos: string[];
};

const ENTITES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", euro: "€", hellip: "…", rsquo: "’", lsquo: "‘", laquo: "«", raquo: "»" };

/** Décode les entités HTML courantes (&amp;, &#39;, &#x27;, &eacute;…). */
export function decoderEntites(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (tout, e: string) => {
    if (e[0] === "#") {
      const code = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : tout;
    }
    const accent = e.match(/^([aeiouyc])(acute|grave|circ|uml|cedil)$/i);
    if (accent) {
      const table: Record<string, string> = { acute: "́", grave: "̀", circ: "̂", uml: "̈", cedil: "̧" };
      return (accent[1] + table[accent[2].toLowerCase()]).normalize("NFC");
    }
    return ENTITES[e.toLowerCase()] ?? tout;
  });
}

/** Texte d'une page → texte d'annonce : entités décodées, balises retirées, blancs resserrés. */
function propre(s: unknown, max: number, multiligne = false): string | null {
  if (typeof s !== "string") return null;
  let t = decoderEntites(s.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, ""));
  t = multiligne
    ? t.replace(/\r\n?/g, "\n").replace(/[ \t ]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim()
    : t.replace(/\s+/g, " ").trim();
  if (t === "") return null;
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

/** Retire le nom du site à la fin d'un titre (« Vélo - leboncoin », « Veste | Vinted »). */
function sansNomDuSite(titre: string): string {
  return titre.replace(/\s*[-|–—]\s*(leboncoin(\.fr)?|vinted(\.\w+)?)\s*$/i, "").trim();
}

/** Prix trouvé dans une page (nombre, « 12.50 », « 12,50 € ») → centimes ; null sinon. */
export function prixDepuisPage(v: unknown): number | null {
  if (Array.isArray(v)) return prixDepuisPage(v[0]);
  let n: number;
  if (typeof v === "number") n = v;
  else if (typeof v === "string") {
    const t = v.replace(/[\s  €]/g, "").replace(/EUR$/i, "");
    if (!/^\d+([.,]\d{1,2})?$/.test(t)) return null;
    n = Number(t.replace(",", "."));
  } else return null;
  if (!Number.isFinite(n) || n < 0) return null;
  const centimes = Math.round(n * 100);
  return centimes <= PRIX_MAX_CENTIMES ? centimes : null;
}

/** Attributs des balises <meta> : property/name → contenus (dans l'ordre de la page). */
function balisesMeta(html: string): Map<string, string[]> {
  const metas = new Map<string, string[]>();
  for (const [balise] of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attrs: Record<string, string> = {};
    for (const m of balise.matchAll(/([a-zA-Z_:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) {
      attrs[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? "";
    }
    const cle = (attrs.property ?? attrs.name ?? attrs.itemprop)?.toLowerCase();
    if (cle && attrs.content !== undefined) metas.set(cle, [...(metas.get(cle) ?? []), attrs.content]);
  }
  return metas;
}

function jsonSur(texte: string): unknown {
  try {
    return JSON.parse(texte);
  } catch {
    return null;
  }
}

/** Objets JSON-LD de la page (tableaux et @graph dépliés). */
function objetsJsonLd(html: string): Record<string, unknown>[] {
  const objets: Record<string, unknown>[] = [];
  const deplier = (x: unknown) => {
    if (Array.isArray(x)) x.forEach(deplier);
    else if (x && typeof x === "object") {
      objets.push(x as Record<string, unknown>);
      const graphe = (x as Record<string, unknown>)["@graph"];
      if (graphe) deplier(graphe);
    }
  };
  for (const m of html.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    deplier(jsonSur(m[1].trim()));
  }
  return objets;
}

const estProduit = (o: Record<string, unknown>) => {
  const t = o["@type"];
  return t === "Product" || (Array.isArray(t) && t.includes("Product"));
};

/** Adresses d'images d'un champ JSON-LD (texte, liste, ImageObject). */
function imagesJsonLd(v: unknown): string[] {
  if (typeof v === "string") return [v];
  if (Array.isArray(v)) return v.flatMap(imagesJsonLd);
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return typeof o.url === "string" ? [o.url] : typeof o.contentUrl === "string" ? [o.contentUrl] : [];
  }
  return [];
}

/** Annonce Leboncoin dans les données de la page (__NEXT_DATA__ → props.pageProps.ad). */
function annonceLeboncoin(html: string): Record<string, unknown> | null {
  const m = html.match(/<script\b[^>]*id\s*=\s*["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i);
  if (!m) return null;
  const donnees = jsonSur(m[1]) as { props?: { pageProps?: { ad?: unknown } } } | null;
  const ad = donnees?.props?.pageProps?.ad;
  return ad && typeof ad === "object" ? (ad as Record<string, unknown>) : null;
}

/** Adresse absolue http(s) d'une image, ou null. */
function adresseImage(src: string, base: URL): string | null {
  try {
    const u = new URL(decoderEntites(src.trim()), base);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Page HTML d'une annonce → titre, description, prix et photos trouvés (chacun peut manquer). */
export function extraireAnnonce(html: string, adresse: URL): AnnonceImportee {
  const lbc = annonceLeboncoin(html);
  const produit = objetsJsonLd(html).find(estProduit) ?? null;
  const metas = balisesMeta(html);
  const meta = (...cles: string[]) => cles.map((c) => metas.get(c)?.[0]).find((v) => v !== undefined && v.trim() !== "");

  const lbcImages = (lbc?.images ?? {}) as Record<string, unknown>;
  const offres = produit?.offers;
  const offre = (Array.isArray(offres) ? offres[0] : offres) as Record<string, unknown> | undefined;

  const titreBalise = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  const titreBrut = propre(lbc?.subject, 300) ?? propre(produit?.name, 300) ?? propre(meta("og:title", "twitter:title"), 300) ?? propre(titreBalise, 300);
  const titre = titreBrut ? sansNomDuSite(titreBrut).slice(0, TITRE_MAX).trim() || null : null;

  const description =
    propre(lbc?.body, DESCRIPTION_MAX, true) ??
    propre(produit?.description, DESCRIPTION_MAX, true) ??
    propre(meta("og:description", "twitter:description", "description"), DESCRIPTION_MAX, true);

  const prixCentimes =
    (typeof lbc?.price_cents === "number" ? prixDepuisPage(lbc.price_cents / 100) : null) ??
    prixDepuisPage(lbc?.price) ??
    prixDepuisPage(offre?.price ?? offre?.lowPrice) ??
    prixDepuisPage(meta("product:price:amount", "og:price:amount", "price"));

  const candidates = [
    ...imagesJsonLd(lbcImages.urls_large),
    ...imagesJsonLd(lbcImages.urls),
    ...imagesJsonLd(produit?.image),
    ...(metas.get("og:image") ?? []),
    ...(metas.get("og:image:secure_url") ?? []),
    ...(metas.get("twitter:image") ?? []),
  ];
  const photos: string[] = [];
  for (const c of candidates) {
    const u = adresseImage(c, adresse);
    if (u && !photos.includes(u)) photos.push(u);
    if (photos.length >= PHOTOS_MAX) break;
  }

  return { titre, description, prixCentimes, photos };
}

/**
 * Titre deviné depuis l'adresse, quand la page n'a pas pu être lue :
 * Vinted « /items/1234567-veste-en-jean-levis » → « Veste en jean levis ». Leboncoin
 * (« /ad/meubles/123 ») ne le contient pas : null.
 */
export function titreDepuisLien(url: URL): string | null {
  const segments = url.pathname.split("/").filter(Boolean);
  const dernier = decodeURIComponent(segments.at(-1) ?? "").replace(/\.html?$/i, "");
  const mots = dernier.replace(/^\d+[-_]?/, "").split(/[-_+]+/).filter(Boolean);
  if (mots.length < 2 || mots.every((m) => /^\d+$/.test(m))) return null;
  const titre = mots.join(" ").replace(/\s+/g, " ").trim().slice(0, TITRE_MAX);
  return titre.length >= 3 ? titre.charAt(0).toUpperCase() + titre.slice(1) : null;
}
