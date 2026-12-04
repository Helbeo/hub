// /admin/invitations/[id]/affiche (T5d) : affiche A4 à imprimer pour un code collectif
// actif du CSE : nom du CSE, QR code du lien /rejoindre?code=…, code en clair, 3 étapes,
// date d'expiration. QR produit côté serveur (src/lib/qr.ts), en SVG.
// Tout autre cas (invitation inconnue, d'un autre CSE, individuelle, inactive) → introuvable.
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { BoutonImprimer } from "@/components/admin/bouton-imprimer";
import { exigerAdmin } from "@/lib/espace-admin";
import { dateLongue, statutInvitation, typeInvitation, type InvitationLue } from "@/lib/invitations";
import { lienCse } from "@/lib/liens-cse";
import { qrSvg } from "@/lib/qr";
import { createClient } from "@/lib/supabase/server";

export default function PageAffiche({ params }: PageProps<"/admin/invitations/[id]/affiche">) {
  return (
    <Suspense fallback={<p className="text-center text-sm text-muted-foreground">Chargement…</p>}>
      <Contenu params={params} />
    </Suspense>
  );
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function Contenu({ params }: { params: Promise<{ id: string }> }) {
  const session = await exigerAdmin();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const supabase = await createClient();
  const { data: invitation, error } = await supabase
    .from("invitations")
    .select("id, email, code, expires_at, used_at, revoked_at, created_at, max_uses, utilisations:invitation_uses(id)")
    .eq("org_id", session.membership.org_id)
    .eq("id", id)
    .maybeSingle<InvitationLue & { max_uses: number; utilisations: { id: number }[] }>();
  if (error) throw new Error(error.message);
  if (!invitation?.code || typeInvitation(invitation) !== "collectif") notFound();
  const nombre = invitation.utilisations.length;
  if (statutInvitation(invitation, new Date(), nombre) !== "active") notFound();

  const lien = await lienCse(session.subdomain, "/rejoindre", { code: invitation.code });
  if (!lien) notFound();
  const qr = qrSvg(lien);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <p className="text-sm text-muted-foreground">Aperçu de l&apos;affiche (format A4).</p>
        <BoutonImprimer />
      </div>
      <article className="affiche mx-auto flex aspect-[210/297] w-full max-w-[210mm] flex-col items-center justify-between gap-6 bg-white p-[8%] text-center text-black shadow-lg print:shadow-none" data-testid="affiche">
        <header className="flex flex-col gap-2">
          <p className="text-sm uppercase tracking-[0.3em] text-neutral-600">Rejoignez votre CSE</p>
          <h1 className="text-4xl font-bold leading-tight">{session.tenant.name}</h1>
        </header>
        <svg
          viewBox={`0 0 ${qr.taille} ${qr.taille}`}
          className="aspect-square w-[60%]"
          role="img"
          aria-label={`QR code : ${lien}`}
          shapeRendering="crispEdges"
          data-testid="qr"
        >
          <rect width={qr.taille} height={qr.taille} fill="#ffffff" />
          <path d={qr.chemin} fill="#000000" />
        </svg>
        <p className="flex flex-col gap-1">
          <span className="text-sm text-neutral-600">Code d&apos;invitation</span>
          <span className="font-mono text-4xl font-bold tracking-[0.2em]" data-testid="code-affiche">{invitation.code}</span>
        </p>
        <ol className="flex w-full flex-col gap-3 text-left text-lg">
          <li><strong>1.</strong> Scannez le QR code avec l&apos;appareil photo de votre téléphone.</li>
          <li><strong>2.</strong> Saisissez votre adresse e-mail, personnelle ou professionnelle.</li>
          <li><strong>3.</strong> Entrez le code reçu par e-mail : vous avez rejoint le CSE.</li>
        </ol>
        <footer className="flex flex-col gap-1 text-sm text-neutral-600">
          <span>Sans QR code, saisissez cette adresse : {lien.replace(/^https?:\/\//, "")}</span>
          <span data-testid="expiration">Valable jusqu&apos;au {dateLongue(invitation.expires_at)}.</span>
        </footer>
      </article>
    </>
  );
}
