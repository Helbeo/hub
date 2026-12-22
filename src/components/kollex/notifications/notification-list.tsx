"use client";

// Centre de notifications : liste, « tout marquer comme lu ».
// Toucher une notification la marque comme lue et ouvre la page concernée.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { markNotificationsReadAction } from "@/app/(modules)/kollex/actions";
import { signalerModification } from "@/components/kollex/ecran-frais";
import { NOTIFICATIONS_READ_EVENT, type NotificationsReadDetail } from "@/components/kollex/notifications/notification-bell";
import { Button } from "@/components/ui/button";
import { formatDateTimeParis } from "@/lib/kollex/paris-time";
import { cn } from "@/lib/utils";
import { T } from "@/lib/kollex/textes";
import { EmptyState } from "@/components/kollex/ui/empty-state";

export type NotificationItem = {
  id: string;
  text: string;
  href: string | null;
  read: boolean;
  created_at: string;
};

function tellBell(detail: NotificationsReadDetail) {
  window.dispatchEvent(new CustomEvent(NOTIFICATIONS_READ_EVENT, { detail }));
}

export function NotificationList({ items }: { items: NotificationItem[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const unread = items.filter((i) => !i.read).length;

  async function markAll() {
    setBusy(true);
    const res = await markNotificationsReadAction(null);
    setBusy(false);
    if (res.ok) tellBell({ all: true });
    router.refresh();
  }

  async function open(item: NotificationItem) {
    if (!item.read) {
      const res = await markNotificationsReadAction([item.id]);
      if (res.ok) tellBell({ all: false, count: 1 });
      signalerModification();
    }
    if (item.href) router.push(item.href);
    else router.refresh();
  }

  if (items.length === 0) {
    return <EmptyState text={T.notifications.aucune} data-testid="notifications-empty" />;
  }

  return (
    <div className="flex flex-col gap-3">
      {unread > 0 ? (
        <Button variant="ghost" className="self-end" disabled={busy} onClick={() => void markAll()} data-testid="notifications-read-all">
          {T.notifications.toutLire}
        </Button>
      ) : null}
      <ul className="flex flex-col gap-2" data-testid="notifications-list">
        {items.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              onClick={() => void open(item)}
              className={cn(
                "flex min-h-14 w-full items-start gap-3 rounded-kl-panel bg-kl-surface p-4 text-left transition-colors hover:bg-kl-surface-2",
              )}
              data-testid="notification-item"
              data-unread={!item.read || undefined}
            >
              <span
                className={cn("mt-2 size-2 shrink-0 rounded-kl-pill", item.read ? "bg-transparent" : "bg-kx-or")}
                aria-label={item.read ? undefined : T.notifications.nonLue}
              />
              <span className="flex flex-1 flex-col gap-0.5">
                <span className={cn("text-[15px]", item.read ? "text-kl-text-2" : "font-medium text-kl-text")}>{item.text}</span>
                <span className="text-[13px] text-kl-muted tabular">{formatDateTimeParis(item.created_at)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
