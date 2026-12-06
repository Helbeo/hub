// Espace d'administration du CSE (T5c) : réservé aux admins du CSE de l'adresse.
// Tout autre cas (visiteur, membre, compte sans CSE, compte d'un autre CSE) → page
// « introuvable », sans redirection. Statut HTTP 200 (cacheComponents : le contrôle a
// lieu pendant la requête, après l'enveloppe), accepté par Lucas : aucun contenu admin
// ne part. Le contenu (en-tête, page) n'est produit qu'APRÈS le contrôle.
// Chaque page et chaque action de /admin appelle aussi exigerAdmin / getAdminSession :
// un layout n'empêche pas la page de s'exécuter (documentation de Next.js).
// Pas de métadonnées propres (titre d'onglet) : elles partiraient avant le contrôle.
import { Suspense } from "react";
import Link from "next/link";
import { LienAccueil, styleAccent } from "@/components/ecran-cse";
import { exigerAdmin } from "@/lib/espace-admin";

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <Suspense fallback={<p className="p-6 text-center text-sm text-muted-foreground">Chargement…</p>}>
      <Garde>{children}</Garde>
    </Suspense>
  );
}

async function Garde({ children }: { children: React.ReactNode }) {
  const session = await exigerAdmin();
  // Thème clair (administration du CSE, comme dans Kollex), accent du CSE calculé pour ce thème (T6e).
  return (
    <div data-theme="light" data-accent style={styleAccent(session.tenant.branding, "clair")} className="flex min-h-full flex-1 flex-col bg-kl-bg text-kl-text">
      <header className="border-b border-kl-line bg-kl-nav print:hidden">
        <div className="mx-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-3 sm:px-8">
          <div className="flex min-w-0 items-baseline gap-3">
            <LienAccueil />
            <span className="flex min-w-0 flex-col">
              <span className="text-[13px] leading-[1.4] font-semibold tracking-[0.14em] text-kl-muted uppercase">Administration</span>
              <span className="truncate font-semibold" data-testid="nom-cse">{session.tenant.name}</span>
            </span>
          </div>
          <nav className="flex items-center gap-1 text-sm font-medium">
            <Link href="/admin/invitations" className={LIEN_NAV}>Invitations</Link>
            <Link href="/admin/membres" className={LIEN_NAV}>Membres</Link>
            <Link href="/" className={LIEN_NAV}>Accueil</Link>
          </nav>
        </div>
        <span aria-hidden className="block h-1 w-full bg-kl-accent" />
      </header>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-5 py-6 sm:px-8 print:m-0 print:block print:max-w-none print:p-0">{children}</main>
    </div>
  );
}

const LIEN_NAV =
  "inline-flex min-h-11 items-center rounded-kl-control px-3 text-kl-text-2 underline-offset-4 hover:bg-kl-surface-2 hover:text-kl-text hover:underline";
