// Résultats d'un sondage (migration 28) : une barre par choix, à la couleur de la brique
// (orange mandarine, --mod-sondages-*), pourcentage des votants et nombre de voix ; choix
// en tête en gras. Composant sans état : utilisé par l'écran salarié et par l'admin.
import { Check } from "lucide-react";
import { enTete, pourcentage, type Choix } from "@/lib/sondages-regles";
import { cn } from "@/lib/utils";

export function Resultats({ options, votants, mesChoix = [] }: { options: readonly Choix[]; votants: number; mesChoix?: readonly string[] }) {
  const tete = enTete(options);
  return (
    <ul className="flex flex-col gap-2.5" data-testid="resultats">
      {options.map((o) => {
        const pct = pourcentage(o.votes, votants);
        const premier = tete.includes(o.id);
        const voix = o.votes ?? 0;
        return (
          <li key={o.id} className="flex flex-col gap-1" data-testid="resultat">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className={cn("flex min-w-0 items-center gap-1.5", premier && "font-semibold")}>
                <span className="break-words">{o.label}</span>
                {mesChoix.includes(o.id) ? (
                  <span className="inline-flex shrink-0 items-center gap-0.5 text-xs font-medium text-mod-sondages-text">
                    <Check aria-hidden className="size-3.5" />
                    Votre choix
                  </span>
                ) : null}
              </span>
              <span className="shrink-0 tabular-nums">
                <span className="font-semibold text-mod-sondages-text" data-testid="pourcentage">{pct} %</span>
                <span className="text-kl-muted"> · {voix} voix</span>
              </span>
            </div>
            <div
              className="h-2.5 overflow-hidden rounded-kl-pill bg-mod-sondages-soft"
              role="meter"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pct}
              aria-label={`${o.label} : ${pct} %`}
            >
              <div
                className={cn("h-full rounded-kl-pill bg-linear-90 from-mod-sondages to-mod-sondages-2", !premier && "opacity-70")}
                style={{ width: `${pct}%` }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
