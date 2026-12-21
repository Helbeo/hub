// /kollex/notifications (K4b) : centre de notifications du jeu, repris de Kollex.
import { Suspense } from "react";
import { NotificationsPage } from "@/components/kollex/notifications/notifications-page";
import { Squelette } from "@/components/squelette";
import { exigerModule } from "@/lib/modules";

async function NotificationsContent() {
  const session = await exigerModule("kollex");
  return <NotificationsPage session={session} />;
}

export default function PageNotifications() {
  return (
    <Suspense fallback={<Squelette forme="liste" />}>
      <NotificationsContent />
    </Suspense>
  );
}
