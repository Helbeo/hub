"use client";

// Dos de carte (image choisie dans src/lib/kollex/brand.ts) avec le nom de l'entreprise du CSE.
// Bleu partout ; doré seulement pour les cartes d'un god pack déjà ouvert.
import { useId } from "react";
import { BRAND } from "@/lib/kollex/brand";
import { cn } from "@/lib/utils";
import { LogoEntreprise } from "./logo-entreprise";
import { useNomEntreprise } from "./nom-entreprise";

export function CardBack({ god = false, className }: { god?: boolean; className?: string }) {
  const uid = `cb${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const nom = useNomEntreprise();
  const { image, imageGod, largeur, hauteur, logo } = BRAND.cardBack;
  return (
    <svg viewBox={`0 0 ${largeur} ${hauteur}`} className={cn("block h-full w-full", className)} aria-hidden focusable="false" data-visuel={god ? "dos-dore" : "dos-bleu"}>
      <image href={god ? imageGod : image} width={largeur} height={hauteur} preserveAspectRatio="none" />
      <LogoEntreprise uid={uid} nom={nom} god={god} logo={logo} />
    </svg>
  );
}
