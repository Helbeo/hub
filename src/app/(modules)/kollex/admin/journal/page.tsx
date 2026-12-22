// /kollex/admin/journal (K5b, repris de Kollex) : journal du jeu, lecture seule des actions
// « kollex_* » du journal du HUB pour le CSE de l'admin. Filtres par type et par période (Paris).
import { Suspense } from "react";
import { classeTitre } from "@/components/ecran-cse";
import { Squelette } from "@/components/squelette";
import { exigerAdminKollex, lireJournal } from "@/lib/kollex/admin";
import { exigerModule } from "@/lib/modules";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { AUDIT_ACTIONS, describeAudit, type AuditNames } from "@/lib/kollex/audit";
import { formatDateParis, formatDateTimeParis } from "@/lib/kollex/paris-time";
import { cn } from "@/lib/utils";
import { T } from "@/lib/kollex/textes";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

async function JournalContent({ searchParams }: PageProps<"/kollex/admin/journal">) {
  const session = exigerAdminKollex(await exigerModule("kollex"));
  const sp = await searchParams;
  const action = typeof sp.action === "string" && sp.action in AUDIT_ACTIONS ? sp.action : "";
  const from = typeof sp.du === "string" && DAY.test(sp.du) ? sp.du : "";
  const to = typeof sp.au === "string" && DAY.test(sp.au) ? sp.au : "";
  const page = Math.max(0, Math.min(1000, Number(typeof sp.page === "string" ? sp.page : 0) || 0));

  const res = await lireJournal(session, { action, du: from, au: to, page });
  if (!res) return <p role="alert" className="text-sm text-kl-danger">{T.journal.erreur}</p>;
  const { lignes: rows, suite: more, noms } = res;
  const names: AuditNames = {
    user: (id) => (typeof id === "string" && noms.membres.get(id)) || T.journal.compteSupprime,
    card: (id) => (typeof id === "string" && noms.cartes.get(id)) || "?",
    badge: (id) => (typeof id === "string" && noms.badges.get(id)) || "?",
    ticket: (id) => (typeof id === "string" && noms.lots.get(id)) || "?",
    date: (iso) => (typeof iso === "string" ? formatDateParis(iso) : ""),
  };
  const author = (id: string | null) => (id ? (noms.membres.get(id) ?? T.journal.kollek) : T.journal.compteSupprime);
  const keep = (p: number) => `?${new URLSearchParams({ ...(action ? { action } : {}), ...(from ? { du: from } : {}), ...(to ? { au: to } : {}), ...(p ? { page: String(p) } : {}) })}`;

  return (
    <>
      <form method="get" className="flex flex-col gap-2 rounded-kl-panel bg-kl-surface p-4 sm:p-5" data-testid="journal-filters">
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-kl-muted">{T.journal.type}</span>
          <select name="action" defaultValue={action} className="h-11 rounded-kl-control border bg-kl-surface px-3 text-base">
            <option value="">{T.journal.tous}</option>
            {Object.entries(AUDIT_ACTIONS).map(([k, label]) => (
              <option key={k} value={k}>{label}</option>
            ))}
          </select>
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-kl-muted">{T.journal.du}</span>
            <input type="date" name="du" defaultValue={from} className="h-11 rounded-kl-control border border-kl-line bg-kl-surface text-kl-text placeholder:text-kl-muted px-3 text-base" />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-kl-muted">{T.journal.au}</span>
            <input type="date" name="au" defaultValue={to} className="h-11 rounded-kl-control border border-kl-line bg-kl-surface text-kl-text placeholder:text-kl-muted px-3 text-base" />
          </label>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" type="submit" className="flex-1" data-testid="journal-apply">{T.journal.filtrer}</Button>
          {action || from || to ? <Link href="/kollex/admin/journal" className={cn(buttonVariants({ variant: "ghost" }), "h-11")}>{T.journal.effacer}</Link> : null}
        </div>
      </form>

      <p className="text-xs text-kl-muted" data-testid="journal-count">{T.journal.resultat(rows.length, more)}</p>
      {rows.length === 0 ? (
        <p className="rounded-kl-panel border border-dashed border-kl-line p-6 text-center text-sm text-kl-muted">{T.journal.aucune}</p>
      ) : (
        <ol className="flex flex-col divide-y rounded-kl-panel bg-kl-surface" data-testid="journal">
          {rows.map((r) => {
            const { title, text } = describeAudit(r.action, r.details, names);
            return (
              <li key={r.id} className="flex flex-col gap-0.5 px-3 py-2.5" data-testid="journal-entry" data-action={r.action}>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-sm font-semibold">{title}</span>
                  <span className="shrink-0 text-[12px] text-kl-muted">{formatDateTimeParis(r.created_at)}</span>
                </div>
                {text ? <p className="text-sm">{text}</p> : null}
                <p className="text-[12px] text-kl-muted">{T.journal.par(author(r.actor_id))}</p>
              </li>
            );
          })}
        </ol>
      )}
      <div className="flex justify-between gap-2">
        {page > 0 ? <Link href={keep(page - 1)} className={cn(buttonVariants({ variant: "outline" }), "h-11")}>{T.journal.plusRecents}</Link> : <span />}
        {more ? <Link href={keep(page + 1)} className={cn(buttonVariants({ variant: "outline" }), "h-11")} data-testid="journal-next">{T.journal.plusAnciens}</Link> : null}
      </div>
    </>
  );
}

export default function JournalPage(props: PageProps<"/kollex/admin/journal">) {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col lg:mx-0 lg:max-w-3xl gap-4">
      <header className="flex flex-col gap-1">
        <h1 className={classeTitre}>{T.journal.titre}</h1>
        <p className="text-sm text-kl-muted">{T.journal.intro}</p>
      </header>
      <Suspense fallback={<Squelette />}>
        <JournalContent {...props} />
      </Suspense>
    </div>
  );
}
