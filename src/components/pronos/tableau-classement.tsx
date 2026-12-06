// Tableau du classement d'un concours PRONOS (P4b) : rang, nom (lien vers la fiche du
// participant), points ; scores exacts et bons résultats (départage) à partir du format tablette. La ligne de l'utilisateur est
// mise en avant. Composant serveur, sans lecture : les lignes viennent du classement en cache.
import Link from "next/link";
import { cn } from "@/lib/utils";
import { rangCourt } from "@/lib/pronos-regles";

export type LigneAffichee = {
  participantId: string;
  rang: number;
  nom: string;
  points: number;
  exacts: number;
  bons: number;
  moi: boolean;
};

export function TableauClassement({ concours, lignes }: { concours: string; lignes: readonly LigneAffichee[] }) {
  return (
    <table className="w-full table-fixed border-collapse text-sm" data-testid="classement">
      <thead>
        <tr className="text-left text-xs text-kl-muted">
          <th scope="col" className="w-11 py-2 pl-3 font-medium">Rang</th>
          <th scope="col" className="py-2 font-medium">Participant</th>
          <th scope="col" className="w-12 py-2 pr-3 text-right font-medium sm:pr-0">Pts</th>
          <th scope="col" className="hidden w-14 py-2 text-right font-medium sm:table-cell" title="Scores exacts">
            <abbr title="Scores exacts" className="no-underline">Ex.</abbr>
          </th>
          <th scope="col" className="hidden w-14 py-2 pr-3 text-right font-medium sm:table-cell" title="Bons résultats">
            <abbr title="Bons résultats" className="no-underline">Bons</abbr>
          </th>
        </tr>
      </thead>
      <tbody>
        {lignes.map((l) => (
          <tr
            key={l.participantId}
            className={cn("border-t border-kl-line", l.moi && "bg-kl-surface-2 font-semibold")}
            data-testid={l.moi ? "ma-ligne" : "ligne-classement"}
          >
            <td className="py-2 pl-3 tabular-nums">{rangCourt(l.rang)}</td>
            <td className="truncate py-2">
              <Link href={`/pronos/${concours}/participant/${l.participantId}`} className="underline-offset-4 hover:underline">
                {l.nom}
                {l.moi ? " (moi)" : ""}
              </Link>
            </td>
            <td className="py-2 pr-3 text-right tabular-nums sm:pr-0">{l.points}</td>
            <td className="hidden py-2 text-right tabular-nums sm:table-cell">{l.exacts}</td>
            <td className="hidden py-2 pr-3 text-right tabular-nums sm:table-cell">{l.bons}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** « 6 déc., 21:47 » (heure de Paris) d'après le recalcul le plus récent. */
export function heureMiseAJour(instants: readonly string[]): string | null {
  if (instants.length === 0) return null;
  const max = instants.reduce((a, b) => (a > b ? a : b));
  return new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(max));
}
