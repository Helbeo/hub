// Page « introuvable », la même pour toute adresse inconnue et pour l'espace
// d'administration refusé (T5c). Aucun lien, aucun indice. Direction artistique : T6e.
import { NomProduit } from "@/components/ecran-cse";

export default function Introuvable() {
  return (
    <div className="flex min-h-full flex-1 flex-col bg-kl-bg text-kl-text">
      <header className="flex min-h-14 items-center border-b border-kl-line px-5 py-2 sm:px-8">
        <NomProduit />
      </header>
      <main className="flex flex-1 flex-col items-center justify-center gap-3 px-5 py-12 text-center">
        <h1 className="font-display text-[30px] leading-[1.1] font-extrabold tracking-[-0.02em] sm:text-[40px]">Page introuvable</h1>
        <p className="text-kl-muted">Vérifiez l&apos;adresse de la page.</p>
      </main>
    </div>
  );
}
