"use client";

// Classeur : progression, répartition par rareté, filtres, grille, vue en grand.
// Sert pour ma collection et pour celle d'un collègue (avec, si les échanges sont
// activés, le bouton « Proposer un échange » dans la vue en grand).
// Les filtres ne font que trier l'affichage des données renvoyées par la base.
import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { Lock, Search, SlidersHorizontal } from "lucide-react";
import { CardDetail } from "@/components/kollex/game/card-detail";
import { Countdown } from "@/components/kollex/game/countdown";
import { GameCard } from "@/components/kollex/game/game-card";
import { buttonVariants } from "@/components/ui/button";
import { Panel } from "@/components/kollex/ui/card";
import { RarityBreakdown } from "@/components/kollex/ui/progress-bar";
import type { Rarity } from "@/lib/kollex/cards";
import type { Collection, CollectionCard } from "@/lib/kollex/game-data";
import type { LockedCard } from "@/lib/kollex/game-data";
import { cn } from "@/lib/utils";
import { T } from "@/lib/kollex/textes";
import { EmptyState } from "@/components/kollex/ui/empty-state";

type Status = "toutes" | "possedees" | "manquantes" | "doublons";

const STATUS: Status[] = ["toutes", "possedees", "manquantes", "doublons"];

// Pastille de couleur de la légende de répartition (couleur d'après rarities.code).
const RARITY_DOT: Record<string, string> = {
  common: "bg-rarity-common",
  uncommon: "bg-rarity-uncommon",
  rare: "bg-rarity-rare",
  epic: "bg-rarity-epic",
  legendary: "bg-rarity-legendary",
};

function normalize(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** Échanges possibles sur la collection d'un collègue (calculé par la base). */
export type TradeContext = { ownerId: string; enabled: boolean; nextOfferAt: string | null; serverNow: string };

export function CollectionView({
  collection,
  rarities,
  locked = [],
  trade,
}: {
  collection: Collection;
  rarities: Rarity[];
  /** Cartes engagées dans une offre en attente (pastille « Verrouillée »). */
  locked?: LockedCard[];
  /** Collection d'un collègue : de quoi afficher « Proposer un échange ». */
  trade?: TradeContext;
}) {
  const byId = useMemo(() => new Map(rarities.map((r) => [r.id, r])), [rarities]);
  const lockedById = useMemo(() => new Map(locked.map((l) => [l.card_id, l])), [locked]);
  const categories = useMemo(() => [...new Set(collection.cards.map((c) => c.category))].sort((a, b) => a.localeCompare(b, "fr")), [collection.cards]);

  const [status, setStatus] = useState<Status>("toutes");
  const [rarity, setRarity] = useState<number | null>(null);
  const [category, setCategory] = useState<string>("");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<CollectionCard | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const close = useCallback(() => setOpen(null), []);

  const shown = useMemo(() => {
    const q = normalize(query.trim());
    return collection.cards.filter((c) => {
      if (status === "possedees" && c.copies === 0) return false;
      if (status === "manquantes" && c.copies > 0) return false;
      if (status === "doublons" && c.copies < 2) return false;
      if (rarity !== null && c.rarity_id !== rarity) return false;
      if (category && c.category !== category) return false;
      if (q && !(normalize(c.number).includes(q) || (c.name && normalize(c.name).includes(q)))) return false;
      return true;
    });
  }, [collection.cards, status, rarity, category, query]);

  const activeFilters = (rarity !== null ? 1 : 0) + (category ? 1 : 0);
  const pct = collection.total_count ? Math.floor((collection.owned_count * 100) / collection.total_count) : 0;
  // Carte vedette : la plus rare possédée (la plus récente à rareté égale) — DESIGN.md §11.1.
  const featured = useMemo(
    () =>
      collection.cards
        .filter((c) => c.copies > 0 && c.name)
        .sort((a, b) => b.rarity_id - a.rarity_id || (b.first_obtained_at ?? "").localeCompare(a.first_obtained_at ?? ""))[0],
    [collection.cards],
  );

  return (
    <div className="flex flex-col gap-4" data-testid="collection">
      {/* Progression + carte vedette */}
      <Panel className="kl-panel-feature px-(--card-spacing)">
        <div className="flex items-center gap-4">
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <p className="font-display text-xl font-bold tabular" data-testid="collection-progress">
              {T.collection.progression(collection.owned_count, collection.total_count, pct)}
            </p>
            <RarityBreakdown
              parts={collection.by_rarity.flatMap((r) => {
                const info = byId.get(r.rarity_id);
                return info ? [{ rarity: info, count: r.owned }] : [];
              })}
              total={collection.total_count}
              label={T.collection.parRarete}
            />
            <ul className="flex flex-wrap gap-x-4 gap-y-1" aria-label={T.collection.parRarete}>
              {collection.by_rarity.filter((r) => r.total > 0).map((r) => {
                const info = byId.get(r.rarity_id);
                return (
                  <li key={r.rarity_id} className="flex items-center gap-1.5 text-[13px] font-medium text-kl-text-2 tabular">
                    <span aria-hidden className={cn("size-2 rounded-kl-pill", RARITY_DOT[info?.code ?? ""] ?? RARITY_DOT.common)} />
                    <span aria-hidden>{info?.symbol}</span>
                    {info?.name} {r.owned}/{r.total}
                  </li>
                );
              })}
            </ul>
          </div>
          {featured ? (
            <button
              type="button"
              onClick={() => setOpen(featured)}
              className="kl-lift flex w-[28%] max-w-36 shrink-0 flex-col items-center gap-1.5 rounded-kl-card-sm"
              aria-label={T.collection.vedette(featured.name ?? "")}
              data-testid="featured-card"
            >
              <GameCard
                card={{ number: featured.number, name: featured.name ?? "", image_path: featured.image_path ?? null, rarity_id: featured.rarity_id }}
                rarity={byId.get(featured.rarity_id)}
                preload
              />
              <span className="text-center text-[12px] font-medium leading-tight text-kl-muted">{T.collection.plusBelle}</span>
            </button>
          ) : null}
        </div>
      </Panel>

      {/* Filtres */}
      <section className="flex flex-col gap-2">
        <div className="flex gap-2">
        <label className="relative flex-1">
          <span className="sr-only">{T.collection.rechercher}</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-kl-muted" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={T.collection.rechercher}
            className="h-11 w-full rounded-kl-control border border-kl-line bg-kl-surface-2 pl-9 pr-3 text-base text-kl-text outline-none placeholder:text-kl-muted focus-visible:border-kl-focus"
          />
        </label>
        <button
          type="button"
          aria-expanded={showFilters}
          onClick={() => setShowFilters((v) => !v)}
          className={cn("flex h-11 items-center gap-1.5 rounded-kl-control border border-kl-line-strong px-3 text-sm font-semibold text-kl-text", (showFilters || activeFilters > 0) && "border-kx-or-texte text-kx-or-texte")}
          data-testid="toggle-filters"
        >
          <SlidersHorizontal className="size-4" aria-hidden />
          {T.collection.filtres}
          {activeFilters > 0 ? <span className="min-w-5 rounded-kl-pill bg-kx-or px-1.5 text-[12px] leading-5 font-semibold text-kx-sur-or tabular">{activeFilters}</span> : null}
        </button>
        </div>
        <div className="grid grid-cols-4 gap-1 rounded-kl-control bg-kl-surface p-1" role="radiogroup">
          {STATUS.map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={status === s}
              onClick={() => setStatus(s)}
              className={cn("h-11 rounded-[9px] text-[13px] font-semibold transition-colors", status === s ? "bg-kl-surface-2 text-kl-text" : "text-kl-muted hover:text-kl-text")}
            >
              {T.collection.statut[s]}
            </button>
          ))}
        </div>
        {showFilters ? (
        <div className="flex flex-col gap-2 rounded-kl-panel bg-kl-surface p-3">
        <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
          <Chip active={rarity === null} onClick={() => setRarity(null)}>{T.collection.toutesRaretes}</Chip>
          {rarities.map((r) => (
            <Chip key={r.id} active={rarity === r.id} onClick={() => setRarity(rarity === r.id ? null : r.id)}>
              <span aria-hidden>{r.symbol}</span> {r.name}
            </Chip>
          ))}
        </div>
        {categories.length > 1 ? (
          <label className="flex items-center gap-2 text-sm">
            <span className="text-kl-muted">{T.collection.categorie}</span>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="h-11 flex-1 rounded-kl-control border border-kl-line bg-kl-surface-2 px-2 text-base text-kl-text"
            >
              <option value="">{T.collection.toutesCategories}</option>
              {categories.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </label>
        ) : null}
        </div>
        ) : null}
        <p className="text-[13px] font-medium text-kl-muted" aria-live="polite">{T.collection.resultat(shown.length)}</p>
      </section>

      {/* Grille */}
      {shown.length === 0 ? (
        <EmptyState text={T.collection.aucune} />
      ) : (
        <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
          {shown.map((c, i) => (
            <li key={c.card_id} className="kl-rise" style={{ "--i": Math.min(i, 12) } as React.CSSProperties}>
              <button
                type="button"
                className="kl-lift relative block w-full rounded-kl-card-sm text-left"
                onClick={() => setOpen(c)}
                data-testid={c.copies > 0 ? "owned-card" : "missing-card"}
                aria-label={c.copies > 0 ? `${c.name} (${c.number})` : T.carte.manquante(c.number)}
              >
                {c.copies > 0 ? (
                  <GameCard
                    card={{ number: c.number, name: c.name ?? "", image_path: c.image_path ?? null, rarity_id: c.rarity_id }}
                    rarity={byId.get(c.rarity_id)}
                    count={c.copies}
                  />
                ) : (
                  <GameCard variant="silhouette" className="[content-visibility:auto]" card={{ number: c.number, name: "", image_path: null, rarity_id: c.rarity_id }} rarity={byId.get(c.rarity_id)} />
                )}
                {lockedById.has(c.card_id) ? (
                  <span className="absolute left-1 top-1 z-10 flex items-center gap-0.5 rounded-kl-pill bg-kl-surface-2 px-1.5 py-0.5 text-[12px] font-semibold text-kl-text-2" data-testid="locked-badge">
                    <Lock className="size-3" aria-hidden />
                    {T.echanges.verrouillee}
                  </span>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      )}

      <CardDetail card={open} rarity={open ? byId.get(open.rarity_id) : undefined} onClose={close}>
        {open ? <TradeArea card={open} rarity={byId.get(open.rarity_id)} lock={lockedById.get(open.card_id)} trade={trade} /> : null}
      </CardDetail>
    </div>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "h-11 shrink-0 rounded-kl-pill border px-3.5 text-[13px] font-semibold whitespace-nowrap transition-colors",
        active ? "border-kx-or-texte bg-kl-surface-2 text-kl-text" : "border-kl-line text-kl-muted hover:text-kl-text",
      )}
    >
      {children}
    </button>
  );
}

/** Sous une carte en grand : pastille « Verrouillée », et pour un collègue le bouton d'échange (ou la raison). */
function TradeArea({ card, rarity, lock, trade }: { card: CollectionCard; rarity?: Rarity; lock?: LockedCard; trade?: TradeContext }) {
  if (card.copies === 0) return null;
  const allLocked = lock !== undefined && lock.locked >= lock.copies;
  const lockedInfo = lock ? (
    <p className="flex items-center justify-center gap-1.5 text-sm text-kl-text-2" data-testid="detail-locked">
      <Lock className="size-4" aria-hidden />
      {T.echanges.verrouilleeAide}
    </p>
  ) : null;
  if (!trade || !trade.enabled) return lockedInfo;
  if (rarity && rarity.tradable === false) {
    return <p className="text-sm text-kl-text-2" data-testid="not-tradable">{T.echanges.nonEchangeable(rarity.name)}</p>;
  }
  if (allLocked) return lockedInfo;
  if (trade.nextOfferAt) {
    return (
      <>
        {lockedInfo}
        <p className="rounded-kl-control bg-kl-surface-2 px-3 py-3 text-center text-sm text-kl-text-2 tabular" data-testid="next-offer-detail">
          <Countdown target={trade.nextOfferAt} serverNow={trade.serverNow} text="prochaineOffre" />
        </p>
      </>
    );
  }
  return (
    <>
    {lockedInfo}
    <Link
      href={`/kollex/joueurs/${trade.ownerId}/echange/${card.card_id}`}
      className={buttonVariants({ size: "lg" })}
      data-testid="propose-trade"
    >
      {T.echanges.proposer}
    </Link>
    </>
  );
}
