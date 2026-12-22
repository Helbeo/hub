// admin.<domaine>/pronos (P6, déplacé dans la console le 21/12/2026) : catalogue des
// compétitions (dates, équipes, reports). Aucun score : ils sont chez chaque client. Super-admins seulement.
import { Suspense } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { classeTitre } from "@/components/ecran-cse";
import { dateLongue } from "@/lib/invitations";
import { exigerSuperAdmin } from "@/lib/super-admin";
import { lireCompetitionsEditeur } from "@/lib/pronos-editeur";
import { Squelette } from "@/components/squelette";

export default function PageEditeur() {
  return (
    <Suspense fallback={<Squelette />}>
      <Contenu />
    </Suspense>
  );
}

async function Contenu() {
  await exigerSuperAdmin();
  const competitions = await lireCompetitionsEditeur();
  return (
    <section className="flex flex-col gap-6" data-testid="editeur">
      <div className="flex flex-col gap-2">
        <h1 className={classeTitre}>Calendrier des matchs</h1>
        <p className="text-sm text-kl-text-2">
          Dates, équipes et reports, communs à tous les clients. Les scores, eux, sont saisis par l&apos;administrateur de chaque client, pour ses propres concours.
        </p>
      </div>
      {competitions.length === 0 ? (
        <p className="text-sm text-muted-foreground">Aucune compétition au catalogue.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-kl-line rounded-kl-control border border-kl-line bg-kl-surface">
          {competitions.map((c) => (
            <li key={c.id}>
              <Link href={`/pronos/${c.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-kl-surface-2" data-testid="competition-editeur">
                <span className="flex min-w-0 flex-col">
                  <span className="truncate font-medium">{c.name} {c.season}</span>
                  <span className="text-xs text-kl-muted">
                    {c.sport === "rugby" ? "Rugby" : "Football"} · du {dateLongue(c.starts_at)} au {dateLongue(c.ends_at)}
                  </span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-kl-muted" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
