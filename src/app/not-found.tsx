// Page « introuvable », la même pour toute adresse inconnue et pour l'espace
// d'administration refusé (T5c). Aucun lien, aucun indice.
export default function Introuvable() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-3xl font-bold tracking-tight">Page introuvable</h1>
      <p className="text-muted-foreground">Vérifiez l&apos;adresse de la page.</p>
    </main>
  );
}
