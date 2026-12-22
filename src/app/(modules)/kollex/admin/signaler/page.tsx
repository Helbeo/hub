// /kollex/admin/signaler (K5b, repris de Kollex) : l'admin du CSE signale un bug ou propose une
// idée / une modification à l'équipe de la plateforme, et retrouve ses propres messages.
import { Suspense } from "react";
import { classeTitre } from "@/components/ecran-cse";
import { Squelette } from "@/components/squelette";
import { exigerAdminKollex, lireSignalements } from "@/lib/kollex/admin";
import { exigerModule } from "@/lib/modules";
import { FeedbackForm } from "@/components/kollex/admin/feedback-form";
import { StatusChip } from "@/components/kollex/ui/status-chip";
import { formatDateTimeParis } from "@/lib/kollex/paris-time";
import { T } from "@/lib/kollex/textes";

async function FeedbackContent() {
  const session = exigerAdminKollex(await exigerModule("kollex"));
  const rows = await lireSignalements(session);

  return (
    <section className="mx-auto flex w-full max-w-md flex-col gap-5 lg:mx-0 lg:max-w-2xl" data-testid="feedback-page">
      <header className="flex flex-col gap-2">
        <h1 className={classeTitre}>{T.signaler.titre}</h1>
        <p className="text-sm text-kl-text-2">{T.signaler.intro}</p>
      </header>
      <FeedbackForm />
      <div className="flex flex-col gap-3">
        <h2 className="font-display text-lg font-bold">{T.signaler.mesSignalements}</h2>
        {rows.length === 0 ? <p className="text-sm text-kl-muted">{T.signaler.aucun}</p> : null}
        <ul className="flex flex-col gap-2" data-testid="feedback-list">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-col gap-1.5 rounded-kl-panel bg-kl-surface p-4" data-testid="feedback-item">
              <div className="flex flex-wrap items-center gap-2">
                <StatusChip>{T.signaler.types[r.kind] ?? r.kind}</StatusChip>
                <StatusChip tone={r.status === "done" ? "accent" : "neutral"}>{T.signaler.statuts[r.status] ?? r.status}</StatusChip>
                <span className="text-[13px] text-kl-muted">{T.signaler.envoyeLe(formatDateTimeParis(r.created_at))}</span>
              </div>
              {r.page ? <p className="text-[13px] text-kl-muted">{r.page}</p> : null}
              <p className="text-sm whitespace-pre-wrap text-kl-text">{r.message}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export default function FeedbackPage() {
  return (
    <Suspense fallback={<Squelette />}>
      <FeedbackContent />
    </Suspense>
  );
}
