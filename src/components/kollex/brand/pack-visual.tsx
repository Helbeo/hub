"use client";

// Dessin du paquet : image bleue (normal) ou dorée (god pack), choisie dans src/lib/kollex/brand.ts,
// avec le nom de l'entreprise du CSE. Chaque copie a ses propres identifiants internes, pour
// pouvoir superposer deux fois le même dessin (haut et corps à la déchirure).
import { useId } from "react";
import { BRAND } from "@/lib/kollex/brand";
import { T } from "@/lib/kollex/textes";
import { cn } from "@/lib/utils";
import { LogoEntreprise } from "./logo-entreprise";
import { useNomEntreprise } from "./nom-entreprise";

export function PackVisual({ god = false, className }: { god?: boolean; className?: string }) {
  const uid = `pk${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const nom = useNomEntreprise();
  const { image, imageGod, largeur, hauteur, logo, textes } = BRAND.pack;
  // Décalage : l'espace ajouté après la dernière lettre ne compte pas dans le centrage.
  const ligne = (t: { y: number; taille: number; espace: number }, texte: string) => (
    <text x={textes.x + t.espace / 2} y={t.y} textAnchor="middle" fontSize={t.taille} letterSpacing={t.espace} style={{ fontFamily: "var(--kl-font-body)", fontWeight: 600, fill: "var(--kx-marque-texte)" }}>
      {texte}
    </text>
  );
  return (
    <svg viewBox={`0 0 ${largeur} ${hauteur}`} className={cn("block h-full w-full", className)} aria-hidden focusable="false" data-visuel={god ? "booster-dore" : "booster-bleu"}>
      <image href={god ? imageGod : image} width={largeur} height={hauteur} preserveAspectRatio="none" />
      <LogoEntreprise uid={uid} nom={nom} god={god} logo={logo} />
      {ligne(textes.booster, T.marque.booster)}
      {ligne(textes.cartes, T.marque.cinqCartes)}
    </svg>
  );
}
