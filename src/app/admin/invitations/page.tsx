// /admin/invitations (T5c) : liste des invitations du CSE, création, lien à copier,
// révocation. Lecture sous RLS (admins de leur CSE) ; écritures par les fonctions
// de la base (actions.ts). Tout le contenu est produit après exigerAdmin().
import { Suspense } from "react";
import { InvitationsAdmin, type LigneInvitation } from "@/components/admin/invitations-admin";
import { exigerAdmin } from "@/lib/espace-admin";
import {
  bornesExpiration,
  codeAffiche,
  dateCourte,
  phraseDomaines,
  statutInvitation,
  typeInvitation,
  type InvitationLue,
} from "@/lib/invitations";
import { lienCse } from "@/lib/liens-cse";
import { createClient } from "@/lib/supabase/server";

export default function PageInvitations() {
  return (
    <Suspense fallback={<p className="text-center text-sm text-muted-foreground">Chargement…</p>}>
      <Contenu />
    </Suspense>
  );
}

type Ligne = InvitationLue & {
  utilisateur: { display_name: string } | null;
  createur: { display_name: string } | null;
};

async function Contenu() {
  const session = await exigerAdmin();
  const supabase = await createClient();
  const [invitations, organisation] = await Promise.all([
    supabase
      .from("invitations")
      .select(
        "id, email, code, expires_at, used_at, revoked_at, created_at, " +
          "utilisateur:memberships!invitations_used_by_org_id_fkey(display_name), " +
          "createur:memberships!invitations_created_by_org_id_fkey(display_name)",
      )
      .order("created_at", { ascending: false })
      .limit(200)
      .returns<Ligne[]>(),
    supabase.from("organizations").select("email_domains").eq("id", session.membership.org_id).maybeSingle<{ email_domains: string[] }>(),
  ]);
  if (invitations.error) throw new Error(invitations.error.message);
  if (organisation.error) throw new Error(organisation.error.message);

  const maintenant = new Date();
  const lienConnexion = await lienCse(session.subdomain, "/connexion");
  const lignes: LigneInvitation[] = await Promise.all(
    (invitations.data ?? []).map(async (i) => {
      const statut = statutInvitation(i, maintenant);
      const type = typeInvitation(i);
      // Lien complet seulement pour une invitation active (le code entier ne part que dans ce cas).
      const lien =
        statut !== "active" ? null : type === "nominative" ? lienConnexion : i.code ? await lienCse(session.subdomain, "/rejoindre", { code: i.code }) : null;
      return {
        id: i.id,
        type,
        email: i.email,
        code: codeAffiche(i.code, statut),
        statut,
        utiliseePar: i.used_at ? (i.utilisateur?.display_name ?? "ancien membre") : null,
        creePar: i.createur?.display_name ?? "ancien membre",
        creeLe: dateCourte(i.created_at),
        expireLe: dateCourte(i.expires_at),
        lien,
      };
    }),
  );

  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight">Invitations</h1>
      <p className="rounded-lg bg-muted px-3 py-2.5 text-sm" data-testid="domaines">
        {phraseDomaines(organisation.data?.email_domains)}
      </p>
      <InvitationsAdmin lignes={lignes} bornes={bornesExpiration(maintenant)} />
    </>
  );
}
