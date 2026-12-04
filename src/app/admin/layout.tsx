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
import { exigerAdmin } from "@/lib/espace-admin";
import { brandColor } from "@/lib/auth-rules";
import { PRODUIT } from "@/lib/produit";
import type { CSSProperties } from "react";

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <Suspense fallback={<p className="p-6 text-center text-sm text-muted-foreground">Chargement…</p>}>
      <Garde>{children}</Garde>
    </Suspense>
  );
}

async function Garde({ children }: { children: React.ReactNode }) {
  const session = await exigerAdmin();
  const couleur = brandColor(session.tenant.branding);
  const style = { "--cse": couleur ?? "var(--primary)", "--cse-texte": couleur ? "#ffffff" : "var(--primary-foreground)" } as CSSProperties;
  return (
    <div style={style} className="flex flex-1 flex-col">
      <header className="border-b border-border print:hidden">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-4 px-4 py-3">
          <div className="flex flex-col">
            <span className="text-xs uppercase tracking-widest text-muted-foreground">{PRODUIT} · Administration</span>
            <span className="font-semibold" data-testid="nom-cse">{session.tenant.name}</span>
          </div>
          <nav className="flex items-center gap-4 text-sm">
            <Link href="/admin/invitations" className="underline underline-offset-4">Invitations</Link>
            <Link href="/admin/membres" className="underline underline-offset-4">Membres</Link>
            <Link href="/" className="underline underline-offset-4">Accueil</Link>
          </nav>
        </div>
        <span aria-hidden className="block h-1 w-full bg-[var(--cse)]" />
      </header>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-6 print:m-0 print:block print:max-w-none print:p-0">{children}</main>
    </div>
  );
}
