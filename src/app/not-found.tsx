// Page « introuvable », la même pour toute adresse inconnue et pour l'espace
// d'administration refusé (T5c). Aucun lien, aucun indice. Direction artistique : D1 (clair).
import { CadreHub, EnTeteHub } from "@/components/ecran-cse";

export default function Introuvable() {
  return (
    <CadreHub>
      <EnTeteHub lien={false} />
      <main className="flex flex-1 flex-col items-center justify-center gap-3 px-5 py-12 text-center">
        <h1 className="font-display text-[30px] leading-[1.1] font-extrabold tracking-[-0.02em] sm:text-[40px]">Page introuvable</h1>
        <p className="text-hub-muted">Vérifiez l&apos;adresse de la page.</p>
      </main>
    </CadreHub>
  );
}
