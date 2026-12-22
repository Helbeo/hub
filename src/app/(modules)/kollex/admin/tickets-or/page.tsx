// /kollex/admin/tickets-or (K5b, repris de Kollex) : liste des lots de ticket d'or et création
// (image privée, bucket kollex-tickets-or).
import { Suspense } from "react";
import { classeTitre } from "@/components/ecran-cse";
import { Squelette } from "@/components/squelette";
import { exigerAdminKollex } from "@/lib/kollex/admin";
import { exigerModule } from "@/lib/modules";
import Link from "next/link";
import { GoldTicketForm } from "@/components/kollex/admin/gold-ticket-form";
import { GoldTicketSlot } from "@/components/kollex/game/gold-ticket-slot";
import { GOLD_STATUS_STYLE as STATUS_STYLE, signImages, type AdminGoldTicket } from "@/lib/kollex/gold-admin";
import { formatDateParis } from "@/lib/kollex/paris-time";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { T } from "@/lib/kollex/textes";

function requestTime(): number {
  return Date.now();
}
function parisDay(ms: number): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
}

async function GoldContent() {
  exigerAdminKollex(await exigerModule("kollex"));
  const supabase = await createClient();
  const { data, error } = await supabase.schema("kollex").rpc("get_admin_gold_tickets");
  if (error) return <p role="alert" className="text-sm text-kl-danger">{error.message}</p>;
  const tickets = await signImages((data ?? []) as AdminGoldTicket[]);
  const now = requestTime();

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col lg:mx-0 lg:max-w-3xl gap-5">
      <header className="flex flex-col gap-1">
        <h1 className={classeTitre}>{T.ticketsOr.titre}</h1>
        <p className="text-sm text-kl-muted">{T.ticketsOr.intro}</p>
      </header>
      <GoldTicketForm today={parisDay(now)} defaultEnd={parisDay(now + 30 * 86400e3)} />
      {tickets.length === 0 ? (
        <p className="text-sm text-kl-muted">{T.ticketsOr.aucun}</p>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="gold-list">
          {tickets.map((t) => (
            <li key={t.id}>
              <Link href={`/kollex/admin/tickets-or/${t.id}`} className="flex gap-3 rounded-kl-panel bg-kl-surface p-3 hover:bg-kl-surface-2" data-testid="gold-item">
                <div className="w-20 shrink-0">
                  <GoldTicketSlot ticket={t} />
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold">{t.name}</p>
                    <span className={cn("shrink-0 rounded-kl-pill px-2 py-0.5 text-xs font-semibold", STATUS_STYLE[t.status])} data-testid="gold-status">{T.ticketsOr.statut[t.status]}</span>
                  </div>
                  <p className="text-xs text-kl-muted">{T.ticketsOr.periode(formatDateParis(t.starts_at), formatDateParis(t.ends_at))}</p>
                  <p className="flex flex-wrap gap-1.5 text-xs" data-testid="gold-counts">
                    <span className="rounded-kl-pill bg-kl-surface-2 px-2 py-0.5 text-kx-or-texte">{T.ticketsOr.distribues(t.won, t.stock)}</span>
                    <span className="rounded-kl-pill bg-kl-surface-2 px-2 py-0.5">{T.ticketsOr.restants(t.remaining)}</span>
                    {t.won - t.delivered > 0 ? <span className="rounded-kl-pill bg-kl-surface-2 px-2 py-0.5 text-kl-text">{T.ticketsOr.aRemettre(t.won - t.delivered)}</span> : null}
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function GoldTicketsPage() {
  return (
    <Suspense fallback={<Squelette />}>
      <GoldContent />
    </Suspense>
  );
}
