// /kollex/admin/cadeaux (K5b, repris de Kollex) : offrir un paquet bonus (à un membre ou à tout le
// CSE) ou une carte, et l'historique des envois (get_admin_gifts, grant_pack, give_card).
import { Suspense } from "react";
import { classeTitre } from "@/components/ecran-cse";
import { Squelette } from "@/components/squelette";
import { exigerAdminKollex } from "@/lib/kollex/admin";
import { exigerModule } from "@/lib/modules";
import { GiftCardForm, type GiftCard } from "@/components/kollex/admin/gift-card-form";
import { GiftPackForm, type GiftPlayer } from "@/components/kollex/admin/gift-pack-form";
import { getRarities } from "@/lib/kollex/game-data";
import { formatDateParis, formatDateTimeParis } from "@/lib/kollex/paris-time";
import { createClient } from "@/lib/supabase/server";
import { T } from "@/lib/kollex/textes";

type PackBatch = {
  created_at: string;
  expires_at: string | null;
  admin_name: string | null;
  to_all: boolean;
  user_name: string | null;
  total: number;
  opened: number;
  pending: number;
  expired: number;
};
type CardGift = { created_at: string; admin_name: string | null; user_name: string | null; card: { id: string; number: string; name: string; rarity_id: number } | null };
type Gifts = { players: GiftPlayer[]; cards: GiftCard[]; pack_batches: PackBatch[]; card_gifts: CardGift[] };

/** Heure du serveur au moment de la requête. */
function requestTime(): number {
  return Date.now();
}

function parisDay(ms: number): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
}

async function GiftsContent() {
  exigerAdminKollex(await exigerModule("kollex"));
  const supabase = await createClient();
  const [{ data, error }, rarities] = await Promise.all([supabase.schema("kollex").rpc("get_admin_gifts"), getRarities()]);
  if (error) return <p role="alert" className="text-sm text-kl-danger">{error.message}</p>;
  const g = data as Gifts;
  const now = requestTime();

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col lg:mx-0 lg:max-w-3xl gap-5">
      <header className="flex flex-col gap-1">
        <h1 className={classeTitre}>{T.cadeaux.titre}</h1>
        <p className="text-sm text-kl-muted">{T.cadeaux.intro}</p>
      </header>

      <GiftPackForm players={g.players} defaultExpiry={parisDay(now + 7 * 86400e3)} minDate={parisDay(now)} />

      <section className="flex flex-col gap-2">
        <h2 className="text-[13px] font-semibold tracking-[0.14em] text-kl-muted uppercase">{T.cadeaux.paquetsTitre}</h2>
        {g.pack_batches.length === 0 ? (
          <p className="text-sm text-kl-muted">{T.cadeaux.aucunPaquet}</p>
        ) : (
          <ul className="flex flex-col gap-2" data-testid="pack-batches">
            {g.pack_batches.map((b) => (
              <li key={`${b.created_at}-${b.user_name ?? ""}`} className="flex flex-col gap-1 rounded-kl-panel bg-kl-surface px-3 py-2" data-testid="pack-batch">
                <p className="text-sm font-medium">{b.to_all ? T.cadeaux.envoiTous : (b.user_name ?? T.cadeaux.compteSupprime)}</p>
                <p className="text-xs text-kl-muted">
                  {T.cadeaux.leParAvant(formatDateTimeParis(b.created_at), b.admin_name, b.expires_at ? formatDateParis(b.expires_at) : null)}
                </p>
                <p className="flex flex-wrap gap-1.5 text-xs" data-testid="pack-batch-counts">
                  <span className="rounded-kl-pill bg-kl-surface-2 px-2 py-0.5 text-kl-text">{T.cadeaux.ouverts(b.opened)}</span>
                  {b.pending > 0 ? <span className="rounded-kl-pill bg-kl-surface-2 px-2 py-0.5 text-kx-or-texte">{T.cadeaux.enAttente(b.pending)}</span> : null}
                  {b.expired > 0 ? <span className="rounded-kl-pill bg-kl-surface-2 px-2 py-0.5 text-kl-muted">{T.cadeaux.expires(b.expired)}</span> : null}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <GiftCardForm players={g.players} cards={g.cards} rarities={rarities} />

      <section className="flex flex-col gap-2">
        <h2 className="text-[13px] font-semibold tracking-[0.14em] text-kl-muted uppercase">{T.cadeaux.cartesTitre}</h2>
        {g.card_gifts.length === 0 ? (
          <p className="text-sm text-kl-muted">{T.cadeaux.aucuneCarteOfferte}</p>
        ) : (
          <ul className="flex flex-col gap-2" data-testid="card-gifts">
            {g.card_gifts.map((c, i) => (
              <li key={`${c.created_at}-${i}`} className="flex flex-col gap-0.5 rounded-kl-panel bg-kl-surface px-3 py-2" data-testid="card-gift">
                <p className="text-sm font-medium">{T.cadeaux.carteOfferte(c.card?.name ?? "?", c.user_name ?? T.cadeaux.compteSupprime)}</p>
                <p className="text-xs text-kl-muted">{T.cadeaux.leParDate(formatDateTimeParis(c.created_at), c.admin_name)}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export default function GiftsPage() {
  return (
    <Suspense fallback={<Squelette />}>
      <GiftsContent />
    </Suspense>
  );
}
