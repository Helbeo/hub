"use client";

// Kollex (K4b, repris de Kollex) : cloche du bandeau : nombre de notifications non lues.
// Pas de mise à jour en direct dans le HUB : le cookie de session est httpOnly (CLAUDE.md),
// le navigateur n'a donc pas de jeton pour Supabase Realtime. Le compteur est recalculé par
// le serveur à chaque page (layout), et baisse aussitôt quand la liste marque des lues.
import { useEffect, useState } from "react";
import Link from "next/link";
import { Bell } from "lucide-react";
import { cn } from "@/lib/utils";
import { T } from "@/lib/kollex/textes";

// Le serveur fait foi à chaque chargement : la mise en page passe key={initialCount}
// pour repartir de sa valeur.
/** Événement envoyé par la liste quand des notifications sont marquées lues. */
export const NOTIFICATIONS_READ_EVENT = "kollek:notifications-read";
export type NotificationsReadDetail = { all: true } | { all: false; count: number };

export function NotificationBell({ initialCount, href }: { initialCount: number; href: string }) {
  const [count, setCount] = useState(initialCount);

  useEffect(() => {
    const onRead = (e: Event) => {
      const d = (e as CustomEvent<NotificationsReadDetail>).detail;
      setCount((c) => (d.all ? 0 : Math.max(0, c - d.count)));
    };
    window.addEventListener(NOTIFICATIONS_READ_EVENT, onRead);
    return () => window.removeEventListener(NOTIFICATIONS_READ_EVENT, onRead);
  }, []);

  return (
    <Link
      href={href}
      aria-label={T.notifications.cloche(count)}
      className="relative flex size-11 items-center justify-center rounded-kl-pill text-kl-text-2 hover:bg-kl-surface-2 hover:text-kl-text"
      data-testid="notification-bell"
    >
      <Bell className="size-5" aria-hidden />
      {count > 0 ? (
        <span
          className={cn(
            "absolute right-0.5 top-0.5 flex h-5 min-w-5 items-center justify-center rounded-kl-pill bg-kx-or px-1 text-[12px] font-semibold text-kx-sur-or tabular",
          )}
          data-testid="notification-count"
        >
          {count > 99 ? "99+" : count}
        </span>
      ) : null}
    </Link>
  );
}
