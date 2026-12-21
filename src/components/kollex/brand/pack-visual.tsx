"use client";

// Dessin du paquet (normal ou god pack), choisi dans src/lib/brand.ts.
// Affiché en ligne (tokens de la DA) ; chaque copie a ses propres identifiants internes,
// pour pouvoir superposer deux fois le même dessin (haut et corps à la déchirure).
import { useId } from "react";
import { BRAND } from "@/lib/kollex/brand";
import { cn } from "@/lib/utils";

export function PackVisual({ god = false, className }: { god?: boolean; className?: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const Art = god ? BRAND.packGod : BRAND.pack;
  return <Art uid={`pk${uid}`} className={cn("block h-full w-full", className)} />;
}
