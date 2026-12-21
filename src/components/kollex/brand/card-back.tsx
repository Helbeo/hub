"use client";

// Dos de carte (visuel choisi dans src/lib/brand.ts), affiché en ligne pour que les tokens s'appliquent.
import { useId } from "react";
import { BRAND } from "@/lib/kollex/brand";
import { cn } from "@/lib/utils";

export function CardBack({ className }: { className?: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const Art = BRAND.cardBack;
  return <Art uid={`cb${uid}`} className={cn("block h-full w-full", className)} />;
}
