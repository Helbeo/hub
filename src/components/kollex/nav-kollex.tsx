"use client";

// Kollex (K4a) : navigation du jeu, reprise de Kollex (bottom-nav.tsx), sous /kollex.
// DA « Écrin clair » : onglet actif en or (texte or foncé, trait or au-dessus).
// Sur téléphone et tablette : barre en bas de l'écran, pensée pour le pouce. Sur ordinateur (écran large) : menu dans le bandeau du haut,
// avec l'onglet « Échanges » quand le CSE les a activés (sur téléphone, les
// échanges restent une icône du bandeau : la barre du bas est déjà pleine).
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeftRight, House, LibraryBig, Sparkles, Trophy, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";
import { T } from "@/lib/kollex/textes";

// prefetch : pages préparées à l'avance avec leurs données (écrans en "use cache: private",
// docs/phases/plan-kollex-fluidite.md). Jamais la
// pioche miracle : sa première lecture fixe les paquets proposés pour la journée (règle du jeu).
const NO_PREFETCH = new Set(["/kollex/pioche"]);

const ITEMS = [
  { href: "/kollex", label: T.nav.accueil, icon: House },
  { href: "/kollex/collection", label: T.nav.collection, icon: LibraryBig },
  { href: "/kollex/pioche", label: T.nav.pioche, icon: Sparkles },
  { href: "/kollex/classement", label: T.nav.classement, icon: Trophy },
  { href: "/kollex/profil", label: T.nav.profil, icon: UserRound },
] as const;

const TRADES_ITEM = { href: "/kollex/echanges", label: T.nav.echanges, icon: ArrowLeftRight } as const;

export function NavKollex({
  variant = "bottom",
  trades = null,
}: {
  variant?: "bottom" | "top";
  /** Échanges activés : nombre d'offres reçues en attente. null = onglet masqué. */
  trades?: { count: number } | null;
}) {
  const pathname = usePathname();
  const isActive = (href: string) => (href === "/kollex" ? pathname === "/kollex" || pathname.startsWith("/kollex/paquet") : pathname === href || pathname.startsWith(`${href}/`));

  if (variant === "top") {
    // Ordinateur : pas d'« Accueil » (le nom du jeu, en haut à gauche, y ramène).
    type NavItem = { href: string; label: string; icon: typeof House };
    const topItems = ITEMS.filter((it) => it.href !== "/kollex").flatMap((it): NavItem[] =>
      it.href === "/kollex/pioche" && trades ? [it, TRADES_ITEM] : [it],
    );
    return (
      <nav aria-label={T.nav.principale} className="hidden lg:block">
        <ul className="flex items-center gap-1">
          {topItems.map(({ href, label, icon: Icon }) => {
            const active = isActive(href);
            const count = href === TRADES_ITEM.href && trades ? trades.count : 0;
            return (
              <li key={href}>
                <Link
                  href={href}
                  prefetch={NO_PREFETCH.has(href) ? undefined : true}
                  aria-current={active ? "page" : undefined}
                  aria-label={href === TRADES_ITEM.href ? T.echanges.lienBandeau(count) : undefined}
                  data-testid={href === TRADES_ITEM.href ? "trades-tab" : undefined}
                  className={cn(
                    "flex h-10 items-center gap-2 rounded-kl-control px-3 text-[15px] font-semibold transition-colors",
                    active ? "bg-kx-or-doux text-kx-or-texte" : "text-kl-muted hover:bg-kl-surface-2 hover:text-kl-text",
                  )}
                >
                  <Icon className="size-5" aria-hidden />
                  {label}
                  {count > 0 ? (
                    <span className="flex h-5 min-w-5 items-center justify-center rounded-kl-pill bg-kx-or px-1 text-[12px] font-semibold text-kx-sur-or tabular">
                      {count > 99 ? "99+" : count}
                    </span>
                  ) : null}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    );
  }

  return (
    <nav
      aria-label={T.nav.principale}
      className="fixed inset-x-0 bottom-0 z-40 border-t border-kl-line bg-kl-nav pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      <ul className="mx-auto grid max-w-md grid-cols-5">
        {ITEMS.map(({ href, label, icon: Icon }) => {
          const active = isActive(href);
          return (
            <li key={href}>
              <Link
                href={href}
                prefetch={NO_PREFETCH.has(href) ? undefined : true}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-16 flex-col items-center justify-center gap-1 border-t-[3px] text-[12px] font-semibold transition-colors",
                  active ? "border-kx-or text-kx-or-texte" : "border-transparent text-kl-muted hover:text-kl-text",
                )}
              >
                <Icon className="size-6" aria-hidden />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
