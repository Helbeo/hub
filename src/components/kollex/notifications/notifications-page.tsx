// Kollex (K4b) : contenu de la page « Notifications » (repris de Kollex).
import { NotificationList, type NotificationItem } from "@/components/kollex/notifications/notification-list";
import { ScreenTitle } from "@/components/kollex/ui/typography";
import type { SessionKollex } from "@/lib/kollex/game-data";
import { getNotifications, notificationHref } from "@/lib/kollex/notifications";
import { T } from "@/lib/kollex/textes";

export async function NotificationsPage({ session }: { session: SessionKollex }) {
  const rows = await getNotifications(session);
  const items: NotificationItem[] = (rows ?? []).map((r) => ({
    id: r.id,
    text: T.notifications.texte(r.type, r.payload ?? {}),
    href: notificationHref(r.type, r.payload ?? {}),
    read: r.read_at !== null,
    created_at: r.created_at,
  }));
  return (
    <section className="mx-auto flex w-full max-w-md flex-col gap-4 lg:max-w-2xl">
      <ScreenTitle>{T.notifications.titre}</ScreenTitle>
      {rows === null ? <p role="alert" className="text-sm font-medium text-kl-danger">{T.notifications.erreur}</p> : <NotificationList items={items} />}
    </section>
  );
}
