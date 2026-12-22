"use client";

// Offrir une carte : un joueur, une carte tirable du CSE, confirmation explicite.
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { giveCardAction } from "@/app/(modules)/kollex/admin/actions";
import type { GiftPlayer } from "@/components/kollex/admin/gift-pack-form";
import { GameCard } from "@/components/kollex/game/game-card";
import { Button } from "@/components/ui/button";
import type { Rarity } from "@/lib/kollex/cards";
import { cn } from "@/lib/utils";
import { T } from "@/lib/kollex/textes";

export type GiftCard = { id: string; number: string; name: string; category: string; rarity_id: number; image_path: string | null };

function normalize(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export function GiftCardForm({ players, cards, rarities }: { players: GiftPlayer[]; cards: GiftCard[]; rarities: Rarity[] }) {
  const router = useRouter();
  const byId = useMemo(() => new Map(rarities.map((r) => [r.id, r])), [rarities]);
  const [userId, setUserId] = useState("");
  const [query, setQuery] = useState("");
  const [rarity, setRarity] = useState<number | null>(null);
  const [cardId, setCardId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const shown = useMemo(() => {
    const q = normalize(query.trim());
    return cards.filter((c) => (rarity === null || c.rarity_id === rarity) && (!q || normalize(c.name).includes(q) || normalize(c.number).includes(q)));
  }, [cards, query, rarity]);
  const card = cards.find((c) => c.id === cardId) ?? null;
  const player = players.find((p) => p.id === userId) ?? null;

  async function send() {
    if (!card || !player) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    const res = await giveCardAction(player.id, card.id);
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setMessage(T.cadeaux.carteOk(card.name, player.display_name));
    setCardId(null);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-3 rounded-kl-panel bg-kl-surface p-4 sm:p-5" data-testid="gift-card">
      <h2 className="font-display text-lg font-bold">{T.cadeaux.carteTitre}</h2>
      <p className="text-sm text-kl-muted">{T.cadeaux.carteAide}</p>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-kl-muted">{T.cadeaux.destinataire}</span>
        <select
          value={userId}
          onChange={(e) => { setUserId(e.target.value); setMessage(null); }}
          className="h-11 rounded-kl-control border bg-kl-surface px-3 text-base"
          data-testid="gift-card-player"
        >
          <option value="">{T.cadeaux.choisirJoueur}</option>
          {players.map((p) => (
            <option key={p.id} value={p.id}>{p.display_name}</option>
          ))}
        </select>
      </label>

      {card && player ? (
        <div role="alertdialog" aria-labelledby="gift-card-confirm" className="flex flex-col gap-3 rounded-kl-control border border-kl-line-strong bg-kl-surface-2 p-3">
          <div className="flex items-center gap-3">
            <div className="w-20 shrink-0">
              <GameCard card={{ number: card.number, name: card.name, image_path: card.image_path, rarity_id: card.rarity_id }} rarity={byId.get(card.rarity_id)} />
            </div>
            <p id="gift-card-confirm" className="text-sm">{T.cadeaux.confirmerCarte(card.name, player.display_name)}</p>
          </div>
          <div className="flex gap-2">
            <Button className="flex-1" disabled={busy} onClick={() => void send()} data-testid="gift-card-confirm">{T.cadeaux.confirmer}</Button>
            <Button variant="ghost" className="flex-1" disabled={busy} onClick={() => setCardId(null)}>{T.cadeaux.annuler}</Button>
          </div>
        </div>
      ) : (
        <>
          <label className="relative">
            <span className="sr-only">{T.cadeaux.rechercher}</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-kl-muted" aria-hidden />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={T.cadeaux.rechercher}
              className="h-11 w-full rounded-kl-control border border-kl-line bg-kl-surface text-kl-text placeholder:text-kl-muted pl-9 pr-3 text-base"
            />
          </label>
          <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
            {[null, ...rarities.map((r) => r.id)].map((id) => {
              const r = id === null ? null : byId.get(id);
              return (
                <button
                  key={id ?? "all"}
                  type="button"
                  onClick={() => setRarity(id)}
                  className={cn("h-11 shrink-0 rounded-kl-pill border px-3 text-xs font-medium", rarity === id ? "border-kx-or-texte bg-kl-surface-2 text-kx-or-texte" : "text-kl-muted")}
                >
                  {r ? `${r.symbol} ${r.name}` : T.cadeaux.toutesRaretes}
                </button>
              );
            })}
          </div>
          {!player ? <p className="text-xs text-kl-muted">{T.cadeaux.choisirAvant}</p> : null}
          {shown.length === 0 ? (
            <p className="py-4 text-center text-sm text-kl-muted">{T.cadeaux.aucuneCarte}</p>
          ) : (
            <ul className="grid max-h-[28rem] grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-5">
              {shown.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                   disabled={!player}
                    onClick={() => { setCardId(c.id); setMessage(null); setError(null); }}
                    className="block w-full rounded-[6%] text-left disabled:opacity-50"
                    aria-label={`${c.name} (${c.number})`}
                    data-testid="gift-card-choice"
                  >
                    <GameCard card={{ number: c.number, name: c.name, image_path: c.image_path, rarity_id: c.rarity_id }} rarity={byId.get(c.rarity_id)} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {message ? <p role="status" className="text-sm text-kl-text" data-testid="gift-card-message">{message}</p> : null}
      {error ? <p role="alert" className="text-sm text-kl-danger" data-testid="gift-card-error">{error}</p> : null}
    </div>
  );
}
