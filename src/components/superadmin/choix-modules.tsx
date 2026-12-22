"use client";

// Choix des modules ouverts à un client (« Nouveau client » et détails d'un client) : une tuile
// par module, avec son pictogramme et un interrupteur. L'interrupteur est une vraie case à cocher
// (role="switch") : clavier, lecteur d'écran et envoi du formulaire restent ceux du navigateur.
import { Gift, LayoutGrid } from "lucide-react";
import { CHARTE_APPLICATIONS, type Charte } from "@/components/accueil/charte-applications";
import { CHARTE_RUBRIQUES } from "@/components/accueil/votre-cse";
import type { ModuleCatalogue } from "@/lib/super-admin";
import { cn } from "@/lib/utils";

const ARDOISE = "bg-linear-135 from-mod-cse to-mod-cse-2 text-mod-cse-on";

/** Pictogramme et couleur d'un module du catalogue ; repli neutre pour un module sans charte. */
function charteModule(code: string): Pick<Charte, "Icone" | "classeIcone"> {
  if (Object.hasOwn(CHARTE_APPLICATIONS, code)) return CHARTE_APPLICATIONS[code as keyof typeof CHARTE_APPLICATIONS];
  if (Object.hasOwn(CHARTE_RUBRIQUES, code)) return { Icone: CHARTE_RUBRIQUES[code as keyof typeof CHARTE_RUBRIQUES].Icone, classeIcone: ARDOISE };
  if (code === "avantages") return { Icone: Gift, classeIcone: "bg-linear-135 from-mod-avantages to-mod-avantages-2 text-mod-avantages-on" };
  return { Icone: LayoutGrid, classeIcone: ARDOISE };
}

/** Interrupteur : à placer dans un <label>. */
export function Interrupteur({ className, ...props }: Omit<React.ComponentProps<"input">, "type" | "role">) {
  return (
    <input
      type="checkbox"
      role="switch"
      className={cn(
        "relative h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full bg-kl-muted/50 transition-colors duration-200 outline-none checked:bg-hub-mint-strong",
        "before:absolute before:top-0.5 before:left-0.5 before:size-5 before:rounded-full before:bg-kl-surface before:shadow-sm before:transition-transform before:duration-200 checked:before:translate-x-5",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kl-focus disabled:cursor-default disabled:opacity-50 motion-reduce:transition-none motion-reduce:before:transition-none",
        className,
      )}
      {...props}
    />
  );
}

export function ChoixModules({
  catalogue,
  choisis,
  changer,
  disabled,
}: {
  catalogue: ModuleCatalogue[];
  choisis: string[];
  changer: (codes: string[]) => void;
  disabled?: boolean;
}) {
  if (catalogue.length === 0) return <p className="text-sm text-kl-muted">Aucun module au catalogue.</p>;
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {catalogue.map((m) => {
        const actif = choisis.includes(m.code);
        const { Icone, classeIcone } = charteModule(m.code);
        return (
          <label
            key={m.code}
            className={cn(
              "flex min-h-14 cursor-pointer items-center gap-3 rounded-kl-control border px-3 py-2 transition-colors",
              actif ? "border-kl-line-strong bg-kl-surface" : "border-kl-line bg-kl-surface-2",
            )}
          >
            <span
              aria-hidden
              className={cn("flex size-9 shrink-0 items-center justify-center rounded-xl transition-[filter,opacity]", classeIcone, !actif && "opacity-50 grayscale")}
            >
              <Icone className="size-[18px]" />
            </span>
            <span className={cn("min-w-0 flex-1 text-sm font-semibold", actif ? "text-kl-text" : "text-kl-text-2")}>{m.name}</span>
            <Interrupteur
              name="modules"
              value={m.code}
              checked={actif}
              disabled={disabled}
              onChange={(e) => changer(e.target.checked ? [...choisis, m.code] : choisis.filter((x) => x !== m.code))}
            />
          </label>
        );
      })}
    </div>
  );
}
