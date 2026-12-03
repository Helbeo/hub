import { PRODUIT } from "@/lib/produit";

// Page d'accueil du socle (tâche 1) : aucune donnée, aucune connexion.
export default function Accueil() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-4xl font-bold tracking-tight">{PRODUIT} — socle</h1>
      <p className="text-muted-foreground">Plateforme multi-applications pour CSE. En construction.</p>
    </main>
  );
}
