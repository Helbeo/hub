"use client";

// Nom de l'entreprise, incliné entre deux arcs, posé sur le booster et le dos de carte.
// Les arcs s'écartent quand le nom prend plusieurs lignes. Couleurs : tokens --kx-marque-*.
import { Saira } from "next/font/google";
import { CAPITALE, INTERLIGNE, composerNom } from "@/lib/kollex/nom-entreprise";

const police = Saira({ subsets: ["latin"], style: "italic", axes: ["wdth"], display: "swap" });

const ARC = "M-94,-39C-52,-82 14,-119 57,-119C98,-119 118,-95 119,-61L112,-61C109,-88 92,-103 62,-103C26,-103 -14,-78 -39,-48Z";
/** Hauteur de texte que les arcs entourent sans s'écarter. */
const HAUTEUR_LIBRE = 56;

type Props = {
  uid: string;
  nom: string;
  god: boolean;
  logo: { x: number; y: number; echelle: number; cadre: { largeur: number; hauteur: number; tailleMax: number } };
};

export function LogoEntreprise({ uid, nom, god, logo }: Props) {
  const c = composerNom(nom, logo.cadre);
  const ton = god ? "dore" : "bleu";
  const accents = /[ÀÂÄÉÈÊËÎÏÔÖÙÛÜŸ]/.test(c.lignes[0] ?? "") ? 6 : 0;
  const ecart = Math.max(0, (c.hauteur - HAUTEUR_LIBRE) / 2) + accents;
  const style = { fontStretch: "125%", fontWeight: 760, fontSize: c.taille.toFixed(1) + "px" };
  return (
    <>
      <defs>
        <linearGradient id={`${uid}-arc`}>
          <stop offset="0" style={{ stopColor: `var(--kx-marque-${ton})` }} />
          <stop offset=".4" style={{ stopColor: `var(--kx-marque-${ton}-clair)` }} />
          <stop offset=".75" style={{ stopColor: `var(--kx-marque-${ton})` }} />
          <stop offset="1" style={{ stopColor: `var(--kx-marque-${ton}-fonce)` }} />
        </linearGradient>
      </defs>
      <g transform={`translate(${logo.x} ${logo.y}) scale(${logo.echelle})`}>
        <g fill={`url(#${uid}-arc)`} strokeWidth="2" strokeLinejoin="round" style={{ stroke: "var(--kx-marque-texte)" }}>
          <path d={ARC} transform={`translate(${(ecart * 0.1).toFixed(1)} ${(-ecart).toFixed(1)})`} />
          <path d={ARC} transform={`translate(${(-ecart * 0.1).toFixed(1)} ${ecart.toFixed(1)}) rotate(180)`} />
        </g>
        <g transform="rotate(-6.2)" textAnchor="middle" className={police.className} style={style}>
          {c.lignes.map((ligne, i) => {
            const y = (-c.hauteur / 2 + c.taille * (CAPITALE + i * INTERLIGNE)).toFixed(1);
            return (
              <g key={i}>
                <text x="2" y={y} dy="5" opacity=".55" style={{ fill: "var(--kx-marque-ombre)" }}>{ligne}</text>
                <text x="0" y={y} style={{ fill: "var(--kx-marque-texte)" }}>{ligne}</text>
              </g>
            );
          })}
        </g>
      </g>
    </>
  );
}
