// /kollex/notifications (K4b) : centre de notifications du jeu, repris de Kollex.
import { Suspense } from "react";
import { cacheLife } from "next/cache";
import { EcranFrais } from "@/components/kollex/ecran-frais";
import { NotificationsPage } from "@/components/kollex/notifications/notifications-page";
import { Squelette } from "@/components/squelette";
import { VIE_ECRAN } from "@/lib/kollex/fraicheur";
import { exigerModule } from "@/lib/modules";

async function NotificationsContent() {
  "use cache: private";
  cacheLife(VIE_ECRAN);
  const renduA = new Date().toISOString();
  const session = await exigerModule("kollex");
  return (
    <EcranFrais renduA={renduA} attente={<Squelette forme="liste" />}>
      <NotificationsPage session={session} />
    </EcranFrais>
  );
}

export default function PageNotifications() {
  return (
    <Suspense fallback={<Squelette forme="liste" />}>
      <NotificationsContent />
    </Suspense>
  );
}
