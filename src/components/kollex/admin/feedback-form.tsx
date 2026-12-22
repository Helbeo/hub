"use client";

// Formulaire « Signaler » (repris de Kollex) : type, message, page concernée (facultative, saisie
// par l'admin). L'appareil (navigateur) est joint automatiquement.
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { submitFeedbackAction } from "@/app/(modules)/kollex/admin/actions";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { T } from "@/lib/kollex/textes";

const KINDS = ["bug", "idea", "change"] as const;
const field = "rounded-kl-control border border-kl-line bg-kl-surface text-kl-text placeholder:text-kl-muted px-3 text-base";

export function FeedbackForm() {
  const router = useRouter();
  const [kind, setKind] = useState<(typeof KINDS)[number]>("bug");
  const [message, setMessage] = useState("");
  const [page, setPage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSent(false);
    const res = await submitFeedbackAction(kind, message, page, navigator.userAgent);
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setMessage("");
    setSent(true);
    router.refresh();
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4 rounded-kl-panel bg-kl-surface p-4 sm:p-5" data-testid="feedback-form">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm text-kl-muted">{T.signaler.type}</legend>
        <div className="flex flex-wrap gap-2" role="radiogroup">
          {KINDS.map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={kind === k}
              onClick={() => setKind(k)}
              className={cn(
                "h-11 rounded-kl-pill border px-4 text-sm font-semibold transition-colors",
                kind === k ? "border-kx-or bg-kx-or text-kx-sur-or" : "border-kl-line text-kl-text-2 hover:bg-kl-surface-2",
              )}
              data-testid={`feedback-kind-${k}`}
            >
              {T.signaler.types[k]}
            </button>
          ))}
        </div>
      </fieldset>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-kl-muted">{T.signaler.message}</span>
        <textarea
          required
          minLength={3}
          maxLength={4000}
          rows={6}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder={T.signaler.messageAide}
          className={cn(field, "py-2")}
          name="feedback-message"
          data-testid="feedback-message"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-kl-muted">{T.signaler.page}</span>
        <input maxLength={200} value={page} onChange={(e) => setPage(e.target.value)} placeholder={T.signaler.pageAide} className={cn(field, "h-11")} name="feedback-page" />
      </label>
      {error ? <p role="alert" className="text-sm text-kl-danger" data-testid="feedback-error">{error}</p> : null}
      {sent ? <p role="status" className="text-sm font-medium text-kl-text" data-testid="feedback-sent">{T.signaler.envoye}</p> : null}
      <Button type="submit" size="lg" disabled={busy || message.trim().length < 3} data-testid="feedback-submit">{T.signaler.envoyer}</Button>
    </form>
  );
}
