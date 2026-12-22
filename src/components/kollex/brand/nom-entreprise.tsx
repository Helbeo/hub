"use client";

// Nom de l'entreprise du CSE courant, donné une fois par le cadre du module (kollex/layout.tsx,
// qui le lit dans la session vérifiée) et repris par tous les boosters et dos de carte.
import { createContext, useContext, type ReactNode } from "react";
import { PRODUIT } from "@/lib/kollex/textes";

const Contexte = createContext<string>(PRODUIT);

export function NomEntreprise({ nom, children }: { nom: string; children: ReactNode }) {
  return <Contexte value={nom}>{children}</Contexte>;
}

export const useNomEntreprise = () => useContext(Contexte);
