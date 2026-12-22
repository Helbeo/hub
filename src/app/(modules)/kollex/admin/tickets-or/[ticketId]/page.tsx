// /kollex/admin/tickets-or/[ticketId] (K5b, repris de Kollex) : détail d'un lot, gagnants, remise,
// prolongation.
import { Suspense } from "react";
import { classeTitre } from "@/components/ecran-cse";
import { Squelette } from "@/components/squelette";
import { exigerAdminKollex } from "@/lib/kollex/admin";
import { exigerModule } from "@/lib/modules";
import { notFound } from "next/navigation";
import { estUuid } from "@/lib/commun-regles";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { GoldExtend, GoldWinners } from "@/components/kollex/admin/gold-winners";
import { GoldTicketSlot } from "@/components/kollex/game/gold-ticket-slot";
import { GOLD_STATUS_STYLE, signImages, type AdminGoldTicket, type GoldWinner } from "@/lib/kollex/gold-admin";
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

async function GoldDetail({ params }: PageProps<"/kollex/admin/tickets-or/[ticketId]">) {
  exigerAdminKollex(await exigerModule("kollex"));
  const { ticketId } = await params;
  if (!estUuid(ticketId)) notFound();
  const supabase = await createClient();
  const { data, error } = await supabase.schema("kollex").rpc("get_admin_gold_ticket", { p_ticket_id: ticketId });
  if (error) return <p role="alert" className="text-sm text-kl-danger">{error.message}</p>;
  const [t] = await signImages([data as AdminGoldTicket & { winners: GoldWinner[] }]);
  const now = requestTime();
  const minEnd = parisDay(Math.max(now, Date.parse(t.ends_at)) + 86400e3);

  return (
    <>
      <div className="flex gap-4">
        <div className="w-28 shrink-0">
          <GoldTicketSlot ticket={t} />
        </div>
        <div className="flex min-w-0 flex-col gap-1.5">
          <h1 className={classeTitre}>{t.name}</h1>
          <span className={cn("w-fit rounded-kl-pill px-2 py-0.5 text-xs font-semibold", GOLD_STATUS_STYLE[t.status])} data-testid="gold-status">{T.ticketsOr.statut[t.status]}</span>
          {t.description ? <p className="text-sm text-kl-muted">{t.description}</p> : null}
          <p className="text-xs text-kl-muted">{T.ticketsOr.periode(formatDateParis(t.starts_at), formatDateParis(t.ends_at))}</p>
          <p className="flex flex-wrap gap-1.5 text-xs" data-testid="gold-counts">
            <span className="rounded-kl-pill bg-kl-surface-2 px-2 py-0.5 text-kx-or-texte">{T.ticketsOr.distribues(t.won, t.stock)}</span>
            <span className="rounded-kl-pill bg-kl-surface-2 px-2 py-0.5">{T.ticketsOr.restants(t.remaining)}</span>
          </p>
        </div>
      </div>
      {t.status === "ended" && t.remaining > 0 ? <GoldExtend ticketId={t.id} remaining={t.remaining} minDay={minEnd} /> : null}
      <section className="flex flex-col gap-2">
        <h2 className="text-[13px] font-semibold tracking-[0.14em] text-kl-muted uppercase">{T.ticketsOr.gagnants}</h2>
        <GoldWinners winners={t.winners} />
      </section>
    </>
  );
}

export default function GoldDetailPage(props: PageProps<"/kollex/admin/tickets-or/[ticketId]">) {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col lg:mx-0 lg:max-w-3xl gap-5">
      <Link href="/kollex/admin/tickets-or" className="flex w-fit items-center gap-1 text-sm text-kl-muted hover:text-foreground">
        <ChevronLeft className="size-4" aria-hidden />
        {T.ticketsOr.retour}
      </Link>
      <Suspense fallback={<Squelette />}>
        <GoldDetail {...props} />
      </Suspense>
    </div>
  );
}
