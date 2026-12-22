// Écrans joueur de KOLLEX (K4a), réservés aux membres d'un CSE qui a le module actif
// (admin compris : l'admin joue, décision du 13/12/2026). Tout autre cas → « introuvable »,
// sans redirection et sans contenu du module. La page et les actions appellent aussi
// exigerModule / getModuleSession : un layout n'empêche pas la page de s'exécuter.
// Arrivée du joueur (record_login : série, quête « Se connecter », jeton du jour) ; jeu pas
// encore lancé → écran d'attente, sans menu (l'admin y trouve le bouton de lancement) ; sinon, menu du jeu et pop-up des badges gagnés
// pas encore vus, cloche des notifications (K4b). Pas de métadonnées propres : elles partiraient avant le contrôle.
import { Suspense } from "react";
import Link from "next/link";
import { Hourglass } from "lucide-react";
import { EcranChargement } from "@/components/squelette";
import { CadreKollex } from "@/components/kollex/cadre-kollex";
import { TradesLink } from "@/components/kollex/trades/trades-link";
import { NotificationBell } from "@/components/kollex/notifications/notification-bell";
import { BadgePopup } from "@/components/kollex/game/badge-popup";
import { Caption, ScreenTitle } from "@/components/kollex/ui/typography";
import { getToday } from "@/lib/kollex/game-data";
import { getUnreadCount } from "@/lib/kollex/notifications";
import { getTradeStatus } from "@/lib/kollex/trades";
import { T } from "@/lib/kollex/textes";
import { exigerModule } from "@/lib/modules";
import { estAdminDuCse } from "@/lib/session-state";
import { buttonVariants } from "@/components/ui/button";

export default function KollexJoueurLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<EcranChargement ecran="cse" forme="kollex" />}>
      <Garde>{children}</Garde>
    </Suspense>
  );
}

async function Garde({ children }: { children: React.ReactNode }) {
  const session = await exigerModule("kollex");
  const today = await getToday();
  const cadre = { nomCse: session.tenant.name, branding: session.tenant.branding };

  if (!today.launched) {
    return (
      <CadreKollex {...cadre} navigation={false}>
        <div data-testid="waiting-screen" className="flex flex-1 flex-col items-center justify-center gap-5 py-10 text-center">
          <div className="grid size-20 place-items-center rounded-kl-pill bg-kx-or-doux text-kx-or-texte">
            <Hourglass className="size-9" aria-hidden />
          </div>
          <div className="flex flex-col gap-3">
            <Caption className="text-[15px]">{T.accueil.bonjour(session.membership.display_name)}</Caption>
            <ScreenTitle>{estAdminDuCse(session) ? T.attente.titreAdmin : T.attente.titre}</ScreenTitle>
            <p className="mx-auto max-w-sm text-kl-text-2">{estAdminDuCse(session) ? T.attente.texteAdmin : T.attente.texte}</p>
          </div>
          {estAdminDuCse(session) && (
            <Link href="/kollex/admin/lancement?visite=1" data-testid="waiting-launch" className={buttonVariants({ size: "lg" })}>
              {T.attente.lancer}
            </Link>
          )}
        </div>
      </CadreKollex>
    );
  }

  // Cloche : non lues recalculées par le serveur (pas de temps réel, cookie httpOnly).
  // Échanges (K4c) : onglet et icône du bandeau seulement si le CSE les a ouverts.
  const [nonLues, echanges] = await Promise.all([getUnreadCount(session), getTradeStatus()]);
  const ouverts = echanges?.trades_enabled ? { count: echanges.received_pending } : null;
  return (
    <CadreKollex
      {...cadre}
      echanges={ouverts}
      droite={
        <>
          {ouverts ? <TradesLink count={ouverts.count} /> : null}
          <NotificationBell key={nonLues} initialCount={nonLues} href="/kollex/notifications" />
        </>
      }
    >
      {children}
      {today.unseen_badges.length > 0 ? <BadgePopup badges={today.unseen_badges} /> : null}
    </CadreKollex>
  );
}
