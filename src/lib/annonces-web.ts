// Petites annonces (migration 29) : lecture d'une page ou d'une photo sur Internet, côté
// serveur, pour l'import d'une annonce depuis son lien (Leboncoin, Vinted…).
//
// Protection contre les requêtes vers le réseau interne (SSRF) :
//   • adresse contrôlée avant tout (analyserLien : http(s), ports 80/443, pas d'IP) ;
//   • résolution DNS faite ICI, et connexion refusée si une adresse obtenue n'est pas
//     publique (adresseInterdite) : le contrôle porte sur l'adresse réellement jointe
//     (pas de contournement par un nom qui change d'adresse entre deux résolutions) ;
//   • redirections suivies à la main (4 au plus), chacune recontrôlée ;
//   • délai court, taille plafonnée (page et photo), aucun cookie, aucun identifiant.
import "server-only";
import { lookup, type LookupAddress } from "node:dns";
import http from "node:http";
import https from "node:https";
import type { LookupFunction } from "node:net";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";
import type { Readable } from "node:stream";
import { adresseInterdite, analyserLien } from "@/lib/annonces-import-regles";

const DELAI_MS = 8000;
const REDIRECTIONS_MAX = 4;
const NAVIGATEUR =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

export class ErreurWeb extends Error {}

export type Reponse = { statut: number; type: string; octets: Uint8Array; url: URL };

/** Résolution DNS qui refuse toute adresse non publique. */
const resolutionSure: LookupFunction = (hote, options, rappel) => {
  lookup(hote, { ...options, all: true }, (erreur, adresses) => {
    if (erreur) return rappel(erreur, "", 0);
    const liste = (adresses as LookupAddress[]).filter((a) => !adresseInterdite(a.address));
    if (liste.length === 0 || liste.length !== (adresses as LookupAddress[]).length) {
      return rappel(new ErreurWeb("Adresse non publique."), "", 0);
    }
    if ((options as { all?: boolean }).all) return (rappel as unknown as (e: null, a: LookupAddress[]) => void)(null, liste);
    rappel(null, liste[0].address, liste[0].family);
  });
};

function requete(url: URL, accepte: string, maxOctets: number): Promise<{ statut: number; type: string; lieu: string | null; octets: Uint8Array }> {
  return new Promise((resoudre, rejeter) => {
    const client = url.protocol === "https:" ? https : http;
    const req = client.request(
      url,
      {
        method: "GET",
        lookup: resolutionSure,
        timeout: DELAI_MS,
        headers: {
          "user-agent": NAVIGATEUR,
          accept: accepte,
          "accept-language": "fr-FR,fr;q=0.9",
          "accept-encoding": "gzip, deflate, br",
        },
      },
      (res) => {
        const statut = res.statusCode ?? 0;
        const type = String(res.headers["content-type"] ?? "").toLowerCase();
        const lieu = typeof res.headers.location === "string" ? res.headers.location : null;
        if (statut >= 300 && statut < 400) {
          res.resume();
          return resoudre({ statut, type, lieu, octets: new Uint8Array() });
        }
        const annonce = Number(res.headers["content-length"] ?? 0);
        if (annonce > maxOctets * 4) {
          res.destroy();
          return rejeter(new ErreurWeb("Fichier trop lourd."));
        }
        const encodage = String(res.headers["content-encoding"] ?? "").toLowerCase();
        let flux: Readable = res;
        if (encodage === "gzip") flux = res.pipe(createGunzip());
        else if (encodage === "deflate") flux = res.pipe(createInflate());
        else if (encodage === "br") flux = res.pipe(createBrotliDecompress());
        const morceaux: Buffer[] = [];
        let total = 0;
        flux.on("data", (m: Buffer) => {
          total += m.length;
          if (total > maxOctets) {
            res.destroy();
            flux.destroy();
            rejeter(new ErreurWeb("Fichier trop lourd."));
            return;
          }
          morceaux.push(m);
        });
        flux.on("end", () => resoudre({ statut, type, lieu, octets: new Uint8Array(Buffer.concat(morceaux)) }));
        flux.on("error", (e) => rejeter(e));
      },
    );
    req.on("timeout", () => req.destroy(new ErreurWeb("Délai dépassé.")));
    req.on("error", (e) => rejeter(e));
    req.end();
  });
}

/**
 * Lit une adresse publique d'Internet (redirections recontrôlées). Lève ErreurWeb (ou une
 * erreur réseau) si l'adresse n'est pas joignable sans risque, trop lente ou trop lourde.
 */
export async function lireSurLeWeb(depart: URL, accepte: string, maxOctets: number): Promise<Reponse> {
  let url = depart;
  for (let i = 0; i <= REDIRECTIONS_MAX; i++) {
    const r = await requete(url, accepte, maxOctets);
    if (r.statut >= 300 && r.statut < 400 && r.lieu) {
      let suivante: URL;
      try {
        suivante = new URL(r.lieu, url);
      } catch {
        throw new ErreurWeb("Redirection invalide.");
      }
      const analyse = analyserLien(suivante.toString());
      if (!analyse.ok) throw new ErreurWeb("Redirection refusée.");
      url = analyse.valeur.url;
      continue;
    }
    return { statut: r.statut, type: r.type, octets: r.octets, url };
  }
  throw new ErreurWeb("Trop de redirections.");
}
