// /kollex/admin (K5a) : tableau de bord du jeu pour l'admin du CSE. État du lancement, cartes
// tirables, raccourcis. L'admin joue aussi (lien « Jouer »).
import { Suspense } from "react";
import Link from "next/link";
import { classeTitre } from "@/components/ecran-cse";
import { buttonVariants } from "@/components/ui/button";
import { Squelette } from "@/components/squelette";
import { exigerAdminKollex, lireEtatJeu } from "@/lib/kollex/admin";
import { formatDateParis } from "@/lib/kollex/paris-time";
import { T } from "@/lib/kollex/textes";
import { exigerModule } from "@/lib/modules";
import { cn } from "@/lib/utils";

async function Contenu() {
  const session = exigerAdminKollex(await exigerModule("kollex"));
  const etat = await lireEtatJeu(session);
  return (
    <section className="flex w-full max-w-3xl flex-col gap-4" data-testid="kollex-admin">
      <h1 className={classeTitre}>Kollex</h1>
      <p className="text-sm text-muted-foreground" data-testid="launch-state">
        {etat.launchedAt ? T.admin.etatLance(formatDateParis(etat.launchedAt)) : T.admin.etatNonLance}
        {" · "}
        {etat.totalTirables} {etat.totalTirables > 1 ? "cartes tirables" : "carte tirable"}
        {" · "}
        {etat.tradesEnabled ? "échanges ouverts" : "échanges fermés"}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {etat.launchedAt ? null : (
          <Link href="/kollex/admin/lancement" className={cn(buttonVariants({ size: "lg" }), "h-12")} data-testid="link-launch">
            {T.admin.raccourciLancement}
          </Link>
        )}
        <Link href="/kollex/admin/catalogue" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-12")}>{T.admin.raccourciCatalogue}</Link>
        <Link href="/kollex/admin/reglages" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-12")}>{T.admin.nav.reglages}</Link>
        <Link href="/admin/invitations" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-12")}>{T.admin.raccourciMembres}</Link>
        <Link href="/kollex" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-12")}>Jouer à Kollex</Link>
      </div>
    </section>
  );
}

export default function PageAdminKollex() {
  return (
    <Suspense fallback={<Squelette />}>
      <Contenu />
    </Suspense>
  );
}
