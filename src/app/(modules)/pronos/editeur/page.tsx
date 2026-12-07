// /pronos/editeur (P6) : catalogue des compétitions, avec le nombre de matchs dont le
// résultat est attendu. Super-admins seulement (sinon « introuvable »).
import { Suspense } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { classeTitre } from "@/components/ecran-cse";
import { dateLongue } from "@/lib/invitations";
import { exigerModule } from "@/lib/modules";
import { exigerEditeur, lireCompetitionsEditeur, lireNombresASaisir } from "@/lib/pronos-editeur";

export default function PageEditeur() {
  return (
    <Suspense fallback={<p className="text-center text-sm text-muted-foreground">Chargement…</p>}>
      <Contenu />
    </Suspense>
  );
}

async function Contenu() {
  await exigerEditeur(await exigerModule("pronos"));
  const [competitions, aSaisir] = await Promise.all([lireCompetitionsEditeur(), lireNombresASaisir()]);
  return (
    <section className="flex flex-col gap-6" data-testid="editeur">
      <div className="flex flex-col gap-2">
        <h1 className={classeTitre}>Scores des matchs</h1>
        <p className="text-sm text-kl-text-2">
          Catalogue commun à tous les CSE : un résultat saisi ici compte dans tous les concours qui ont ce match.
        </p>
      </div>
      {competitions.length === 0 ? (
        <p className="text-sm text-muted-foreground">Aucune compétition au catalogue.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-kl-line rounded-kl-control border border-kl-line bg-kl-surface">
          {competitions.map((c) => {
            const n = aSaisir.get(c.id) ?? 0;
            return (
              <li key={c.id}>
                <Link href={`/pronos/editeur/${c.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-kl-surface-2" data-testid="competition-editeur">
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate font-medium">{c.name} {c.season}</span>
                    <span className="text-xs text-kl-muted">
                      {c.sport === "rugby" ? "Rugby" : "Football"} · du {dateLongue(c.starts_at)} au {dateLongue(c.ends_at)}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    {n > 0 ? (
                      <span className="rounded-full border border-kl-accent px-2 py-0.5 text-xs font-medium text-kl-accent-text" data-testid="a-saisir">
                        {n} à saisir
                      </span>
                    ) : null}
                    <ChevronRight className="size-4 text-kl-muted" aria-hidden />
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
