// /pronos/admin (P5a) : concours du CSE, brouillons compris, pour ses admins.
// Garde du module puis rôle admin (sinon « introuvable »), lectures filtrées sur le CSE.
import { Suspense } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { classeBouton, classeBoutonSecondaire, classeTitre } from "@/components/ecran-cse";
import { PastilleStatut } from "@/components/pronos-admin/pastille";
import { dateLongue } from "@/lib/invitations";
import { exigerModule } from "@/lib/modules";
import { exigerAdminPronos, lireConcoursAdmin } from "@/lib/pronos-admin";
import { estEditeur } from "@/lib/pronos-editeur";

export default function PageAdminConcours() {
  return (
    <Suspense fallback={<p className="text-center text-sm text-muted-foreground">Chargement…</p>}>
      <Contenu />
    </Suspense>
  );
}

async function Contenu() {
  const session = exigerAdminPronos(await exigerModule("pronos"));
  const [concours, editeur] = await Promise.all([lireConcoursAdmin(session), estEditeur(session)]);
  return (
    <section className="flex flex-col gap-6" data-testid="admin-pronos">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className={classeTitre}>Concours PRONOS</h1>
      </div>
      <Link href="/pronos/admin/nouveau" className={classeBouton}>Nouveau concours</Link>
      {concours.length === 0 ? (
        <p className="text-sm text-muted-foreground">Aucun concours. Créez le premier à partir d&apos;une compétition du catalogue.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-kl-line rounded-kl-control border border-kl-line bg-kl-surface">
          {concours.map((c) => (
            <li key={c.id}>
              <Link href={`/pronos/admin/${c.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-kl-surface-2" data-testid="concours-admin">
                <span className="flex min-w-0 flex-col">
                  <span className="truncate font-medium">{c.title}</span>
                  <span className="text-xs text-kl-muted">
                    {c.competition ? `${c.competition.name} · ` : "Questions libres · "}clôture le {dateLongue(c.closes_at)}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  <PastilleStatut statut={c.status} />
                  <ChevronRight className="size-4 text-kl-muted" aria-hidden />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {editeur ? (
        <Link href="/pronos/editeur" className={classeBoutonSecondaire} data-testid="lien-editeur">Saisir les scores (Éditeur)</Link>
      ) : null}
    </section>
  );
}
