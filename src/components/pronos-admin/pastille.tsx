// Statut d'un concours (brouillon, ouvert, terminé) dans l'administration PRONOS (P5a).
import { LIBELLE_STATUT, type Statut } from "@/lib/pronos-admin-regles";
import { cn } from "@/lib/utils";

export function PastilleStatut({ statut }: { statut: Statut }) {
  return (
    <span
      className={cn(
        "rounded-full border px-2 py-0.5 text-xs font-medium",
        statut === "ouvert" ? "border-kl-accent text-kl-accent-text" : "border-kl-line text-kl-text-2",
      )}
      data-testid="statut"
    >
      {LIBELLE_STATUT[statut]}
    </span>
  );
}
