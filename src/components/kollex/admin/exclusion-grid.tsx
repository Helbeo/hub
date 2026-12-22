"use client";

// Catalogue du CSE vu par l'admin : exclure / réintégrer des cartes.
// Les compteurs et l'état « exclue » viennent du serveur ; après chaque
// action, la page est relue (la base reste seule juge du minimum).
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { setExclusionAction } from "@/app/(modules)/kollex/admin/actions";
import { GameCard } from "@/components/kollex/game/game-card";
import { Button } from "@/components/ui/button";
import { RarityChip } from "@/components/kollex/ui/rarity-chip";
import type { Rarity } from "@/lib/kollex/cards";
import { cn } from "@/lib/utils";
import { T } from "@/lib/kollex/textes";

export type AdminCard = { id: string; number: string; name: string; category: string; rarity_id: number; image_path: string | null; excluded: boolean };
export type RarityQuota = Rarity & { min: number; kept: number };

type Status = "toutes" | "gardees" | "exclues";

function normalize(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export function ExclusionGrid({ cards, quotas, launched }: { cards: AdminCard[]; quotas: RarityQuota[]; launched: boolean }) {
  const router = useRouter();
  const byId = useMemo(() => new Map(quotas.map((r) => [r.id, r])), [quotas]);
  const categories = useMemo(() => [...new Set(cards.map((c) => c.category))].sort((a, b) => a.localeCompare(b, "fr")), [cards]);
  const [status, setStatus] = useState<Status>("toutes");
  const [rarity, setRarity] = useState<number | null>(null);
  const [category, setCategory] = useState("");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [, startTransition] = useTransition();

  const shown = useMemo(() => {
    const q = normalize(query.trim());
    return cards.filter((c) => {
      if (status === "gardees" && c.excluded) return false;
      if (status === "exclues" && !c.excluded) return false;
      if (rarity !== null && c.rarity_id !== rarity) return false;
      if (category && c.category !== category) return false;
      if (q && !(normalize(c.name).includes(q) || normalize(c.number).includes(q))) return false;
      return true;
    });
  }, [cards, status, rarity, category, query]);

  async function toggle(c: AdminCard) {
    setBusy(c.id);
    setMessage(null);
    const res = await setExclusionAction(c.id, !c.excluded);
    if (res.ok) {
      setMessage({ kind: "ok", text: c.excluded ? T.catalogueAdmin.reintegreeOk(c.name) : T.catalogueAdmin.exclueOk(c.name) });
      startTransition(() => router.refresh());
    } else {
      setMessage({ kind: "error", text: res.error });
    }
    setBusy(null);
  }

  return (
    <div className="flex flex-col gap-4" data-testid="exclusions">
      {launched ? (
        <p className="rounded-kl-control border border-kl-line-strong bg-kl-surface-2 px-4 py-3 text-sm text-kx-or-texte" data-testid="launched-banner">
          {T.catalogueAdmin.bandeauLance}
        </p>
      ) : null}

      {/* Compteurs par rareté */}
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-5" data-testid="quotas">
        {quotas.map((r) => (
          <li key={r.id} className={cn("flex flex-col items-start gap-1.5 rounded-kl-panel border border-transparent bg-kl-surface px-3 py-2.5", r.kept <= r.min && "border-kx-or-texte")}>
            <RarityChip rarity={r} />
            <p className="text-[13px] text-kl-muted tabular">{T.catalogueAdmin.gardees(r.kept, r.min)}</p>
          </li>
        ))}
      </ul>

      {message ? (
        <div
          role={message.kind === "error" ? "alert" : "status"}
          data-testid={message.kind === "error" ? "exclusion-error" : "exclusion-ok"}
          className={cn("flex items-start justify-between gap-3 rounded-kl-control px-4 py-3 text-sm", message.kind === "error" ? "bg-destructive/15 text-kl-danger" : "bg-kl-surface-2 text-kl-text")}
        >
          <span>{message.text}</span>
          <button type="button" className="text-xs underline" onClick={() => setMessage(null)}>{T.catalogueAdmin.fermer}</button>
        </div>
      ) : null}

      {/* Filtres */}
      <div className="flex flex-col gap-2">
        <label className="relative">
          <span className="sr-only">{T.catalogueAdmin.rechercher}</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-kl-muted" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={T.catalogueAdmin.rechercher}
            className="h-11 w-full rounded-kl-control border border-kl-line bg-kl-surface text-kl-text placeholder:text-kl-muted pl-9 pr-3 text-base outline-none focus-visible:border-kl-focus"
          />
        </label>
        <div className="flex flex-wrap gap-2">
          <div className="grid grid-cols-3 gap-1 rounded-kl-control bg-kl-surface-2 p-1" role="radiogroup">
            {(["toutes", "gardees", "exclues"] as Status[]).map((s) => (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={status === s}
                onClick={() => setStatus(s)}
                className={cn("h-11 rounded-kl-control px-3 text-xs font-medium", status === s ? "bg-kl-surface shadow" : "text-kl-muted")}
              >
                {T.catalogueAdmin.statut[s]}
              </button>
            ))}
          </div>
          <select value={rarity ?? ""} onChange={(e) => setRarity(e.target.value ? Number(e.target.value) : null)} className="h-11 rounded-kl-control border bg-kl-surface px-2 text-sm">
            <option value="">{T.collection.toutesRaretes}</option>
            {quotas.map((r) => (
              <option key={r.id} value={r.id}>{r.symbol} {r.name}</option>
            ))}
          </select>
          {categories.length > 1 ? (
            <select value={category} onChange={(e) => setCategory(e.target.value)} className="h-11 rounded-kl-control border bg-kl-surface px-2 text-sm">
              <option value="">{T.collection.toutesCategories}</option>
              {categories.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          ) : null}
        </div>
        <p className="text-xs text-kl-muted" aria-live="polite">{T.catalogueAdmin.resultat(shown.length)}</p>
      </div>

      {shown.length === 0 ? (
        <p className="py-8 text-center text-sm text-kl-muted">{T.catalogueAdmin.aucune}</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          {shown.map((c) => (
            <li key={c.id} className="flex flex-col gap-1.5" data-testid="admin-card" data-excluded={c.excluded}>
              <div className={cn("relative", c.excluded && "opacity-40 grayscale")}>
                <GameCard card={c} rarity={byId.get(c.rarity_id)} />
                {c.excluded ? (
                  <span className="absolute inset-x-0 top-1/2 -translate-y-1/2 bg-kl-surface/90 py-1 text-center text-xs font-semibold uppercase tracking-wide text-kl-text">
                    {T.catalogueAdmin.exclue}
                  </span>
                ) : null}
              </div>
              <p className="truncate text-xs" title={c.name}>
                <span className="text-kl-muted">{c.number}</span> {c.name}
              </p>
              <Button
                variant={c.excluded ? "outline" : "destructive"}
                
               disabled={busy !== null}
                onClick={() => void toggle(c)}
                data-testid="toggle-exclusion"
              >
                {c.excluded ? T.catalogueAdmin.reintegrer : T.catalogueAdmin.exclure}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
