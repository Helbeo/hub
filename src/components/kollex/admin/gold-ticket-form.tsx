"use client";

// Création d'un lot de ticket d'or (repris de Kollex). L'image part avec le formulaire : le serveur
// la contrôle et la dépose dans le dossier du CSE du bucket privé (la session du HUB n'est pas
// lisible par le navigateur, cookie httpOnly).
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createGoldTicketAction } from "@/app/(modules)/kollex/admin/actions";
import { Button } from "@/components/ui/button";
import { T } from "@/lib/kollex/textes";

const MAX_BYTES = 3 * 1024 * 1024;
const TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

export function GoldTicketForm({ today, defaultEnd }: { today: string; defaultEnd: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [stock, setStock] = useState(1);
  const [startDay, setStartDay] = useState(today);
  const [endDay, setEndDay] = useState(defaultEnd);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  function pick(f: File | null) {
    setError(null);
    if (f && !TYPES[f.type]) return setError(T.ticketsOr.imageFormat);
    if (f && f.size > MAX_BYTES) return setError(T.ticketsOr.imageTropLourde);
    setFile(f);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setMessage(null);
    const fd = new FormData();
    fd.set("name", name);
    fd.set("description", description);
    fd.set("stock", String(stock));
    fd.set("startDay", startDay);
    fd.set("endDay", endDay);
    if (file) fd.set("image", file);
    const res = await createGoldTicketAction(fd);
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setMessage(T.ticketsOr.cree);
    setOpen(false);
    setName("");
    setDescription("");
    setFile(null);
    setStock(1);
    router.refresh();
  }

  if (!open) {
    return (
      <div className="flex flex-col gap-2">
        <Button  onClick={() => { setOpen(true); setMessage(null); }} data-testid="gold-new">{T.ticketsOr.creer}</Button>
        {message ? <p role="status" className="text-sm text-kl-text" data-testid="gold-message">{message}</p> : null}
      </div>
    );
  }

  const field = "h-11 rounded-kl-control border border-kl-line bg-kl-surface text-kl-text placeholder:text-kl-muted px-3 text-base";
  return (
    <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-3 rounded-kl-panel bg-kl-surface p-4 sm:p-5" data-testid="gold-form">
      <h2 className="font-display text-lg font-bold">{T.ticketsOr.creer}</h2>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-kl-muted">{T.ticketsOr.nom}</span>
        <input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} className={field} name="gold-name" />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-kl-muted">{T.ticketsOr.description}</span>
        <textarea maxLength={500} rows={3} value={description} onChange={(e) => setDescription(e.target.value)} className="rounded-kl-control border border-kl-line bg-kl-surface text-kl-text placeholder:text-kl-muted px-3 py-2 text-base" name="gold-description" />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-kl-muted">{T.ticketsOr.image}</span>
        <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => pick(e.target.files?.[0] ?? null)} className="text-sm" name="gold-image" />
        <span className="text-xs text-kl-muted">{T.ticketsOr.imageDefaut}</span>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-kl-muted">{T.ticketsOr.stock}</span>
        <input type="number" required min={1} max={10000} value={stock} onChange={(e) => setStock(Number(e.target.value))} className={field} name="gold-stock" />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-kl-muted">{T.ticketsOr.debut}</span>
          <input type="date" required min={today} value={startDay} onChange={(e) => setStartDay(e.target.value)} className={field} name="gold-start" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-kl-muted">{T.ticketsOr.fin}</span>
          <input type="date" required min={startDay} value={endDay} onChange={(e) => setEndDay(e.target.value)} className={field} name="gold-end" />
        </label>
      </div>
      {error ? <p role="alert" className="text-sm text-kl-danger" data-testid="gold-error">{error}</p> : null}
      <div className="flex gap-2">
        <Button type="submit" className="flex-1" disabled={busy} data-testid="gold-submit">{T.ticketsOr.enregistrer}</Button>
        <Button type="button" variant="ghost" disabled={busy} onClick={() => setOpen(false)}>{T.ticketsOr.annuler}</Button>
      </div>
    </form>
  );
}
