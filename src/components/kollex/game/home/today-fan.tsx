// Accueil, paquet du jour déjà ouvert : les cartes du jour en éventail (DESIGN.md §11.1).
// Un toucher ouvre le récapitulatif du paquet.
import Link from "next/link";
import { GameCard } from "@/components/kollex/game/game-card";
import { GoldTicketSlot } from "@/components/kollex/game/gold-ticket-slot";
import type { Rarity } from "@/lib/kollex/cards";
import type { PackCard } from "@/lib/kollex/game-data";
import { T } from "@/lib/kollex/textes";

// Position de chaque carte dans l'éventail (5 cartes) : rotation et décalage.
const FAN = [
  { r: -14, x: -104, y: 16 },
  { r: -7, x: -54, y: 5 },
  { r: 0, x: 0, y: 0 },
  { r: 7, x: 54, y: 5 },
  { r: 14, x: 104, y: 16 },
];

export function TodayFan({ cards, rarities, href }: { cards: PackCard[]; rarities: Rarity[]; href: string }) {
  const byId = new Map(rarities.map((r) => [r.id, r]));
  // La plus rare au centre, au premier plan : c'est elle qu'on veut revoir.
  const sorted = [...cards].sort((a, b) => weight(a) - weight(b));
  const order = [0, 1, 3, 4, 2].slice(0, sorted.length); // places : bords d'abord, centre en dernier
  const placed = sorted.map((c, i) => ({ c, slot: FAN[order[i]] ?? FAN[2] }));

  return (
    <Link href={href} aria-label={T.accueil.revoirPaquet} className="group relative mx-auto mb-6 block h-40 w-full max-w-sm sm:h-56 lg:h-64 lg:max-w-md" data-testid="today-fan">
      {placed.map(({ c, slot }, i) => (
        <div
          key={c.position}
          // Largeur 26 % du bloc, centrée (marge −13 %), puis décalée selon sa place.
          className="kl-rise absolute bottom-0 left-1/2 -ml-[13%] w-[26%]"
          style={{ "--i": i, zIndex: i } as React.CSSProperties}
        >
          <div className="transition-transform duration-300 ease-out group-hover:-translate-y-2">
            <div className="origin-bottom" style={{ transform: `translateX(${slot.x}%) translateY(${slot.y}px) rotate(${slot.r}deg)` }}>
              {c.gold_ticket ? (
                <GoldTicketSlot ticket={{ name: c.name, description: c.description, image_url: c.image_url }} size="sm" />
              ) : (
                <GameCard card={c} rarity={byId.get(c.rarity_id)} isNew={c.is_new} />
              )}
            </div>
          </div>
        </div>
      ))}
    </Link>
  );
}

function weight(c: PackCard): number {
  return c.gold_ticket ? 99 : c.rarity_id;
}
