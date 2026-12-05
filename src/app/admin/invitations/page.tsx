// /admin/invitations (T5c, T5d) : liste des invitations du CSE, création (code
// individuel ou collectif), lien à copier, compteur d'utilisations, affiche,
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
  max_uses: number;
  role: "member" | "admin";
  utilisateur: { display_name: string } | null;
  createur: { display_name: string } | null;
  utilisations: { used_at: string; membre: { display_name: string } | null }[];
};

async function Contenu() {
  const session = await exigerAdmin();
  const supabase = await createClient();
  const [invitations, organisation] = await Promise.all([
    supabase
      .from("invitations")
      .select(
        "id, email, code, expires_at, used_at, revoked_at, created_at, max_uses, role, " +
          "utilisateur:memberships!invitations_used_by_org_id_fkey(display_name), " +
          "createur:memberships!invitations_created_by_org_id_fkey(display_name), " +
          "utilisations:invitation_uses(used_at, membre:memberships(display_name))",
      )
      .eq("org_id", session.membership.org_id)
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
      const nombre = i.utilisations.length;
      const statut = statutInvitation(i, maintenant, nombre);
      const type = typeInvitation(i);
      // Lien complet seulement pour une invitation active (le code entier ne part que dans ce cas).
      const lien =
        statut !== "active" ? null : type === "nominative" ? lienConnexion : i.code ? await lienCse(session.subdomain, "/rejoindre", { code: i.code }) : null;
      return {
        id: i.id,
        type,
        admin: i.role === "admin",
        email: i.email,
        code: codeAffiche(i.code, statut),
        statut,
        utiliseePar: i.used_at ? (i.utilisateur?.display_name ?? "ancien membre") : null,
        creePar: i.createur?.display_name ?? "ancien membre",
        creeLe: dateCourte(i.created_at),
        expireLe: dateCourte(i.expires_at),
        lien,
        places: i.max_uses,
        utilisations: nombre,
        // Code collectif : qui l'a utilisé (nom affiché, date), plus récent d'abord.
        membres:
          type === "collectif"
            ? [...i.utilisations]
                .sort((a, b) => b.used_at.localeCompare(a.used_at))
                .map((u) => ({ nom: u.membre?.display_name ?? "ancien membre", le: dateCourte(u.used_at) }))
            : [],
      };
    }),
  );

  return (
    <>
      <h1 className="font-display text-[30px] leading-[1.1] font-extrabold tracking-[-0.02em] sm:text-[40px]">Invitations</h1>
      <p className="rounded-kl-control bg-kl-surface-2 px-3 py-2.5 text-sm text-kl-text-2" data-testid="domaines">
        {phraseDomaines(organisation.data?.email_domains)}
      </p>
      <InvitationsAdmin lignes={lignes} bornes={bornesExpiration(maintenant)} />
    </>
  );
}
