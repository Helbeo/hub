// /admin/membres (T5d) : membres du CSE (nom, rôle, arrivée, code utilisé) et retrait,
// avec confirmation. Lecture sous RLS ; retrait par la base (actions.ts).
// Tout le contenu est produit après exigerAdmin().
import { Suspense } from "react";
import { MembresAdmin, type LigneMembre } from "@/components/admin/membres-admin";
import { roleLabel } from "@/lib/auth-rules";
import { exigerAdmin } from "@/lib/espace-admin";
import { codeAffiche, dateCourte, statutInvitation, typeInvitation, type InvitationLue } from "@/lib/invitations";
import { createClient } from "@/lib/supabase/server";

export default function PageMembres() {
  return (
    <Suspense fallback={<p className="text-center text-sm text-muted-foreground">Chargement…</p>}>
      <Contenu />
    </Suspense>
  );
}

type Membre = {
  user_id: string;
  role: "member" | "admin";
  display_name: string;
  created_at: string;
  utilisations: { used_at: string; invitation: (InvitationLue & { max_uses: number }) | null }[];
};

async function Contenu() {
  const session = await exigerAdmin();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("memberships")
    .select(
      "user_id, role, display_name, created_at, " +
        "utilisations:invitation_uses(used_at, invitation:invitations(id, email, code, expires_at, used_at, revoked_at, created_at, max_uses))",
    )
    .eq("org_id", session.membership.org_id)
    .order("created_at", { ascending: true })
    .returns<Membre[]>();
  if (error) throw new Error(error.message);
  const membres = data ?? [];

  // Places prises de chaque code utilisé (statut « complet » d'un code collectif).
  const ids = [...new Set(membres.flatMap((m) => m.utilisations.map((u) => u.invitation?.id).filter((x): x is string => !!x)))];
  const compte = new Map<string, number>();
  if (ids.length) {
    const usages = await supabase
      .from("invitation_uses")
      .select("invitation_id")
      .eq("org_id", session.membership.org_id)
      .in("invitation_id", ids)
      .returns<{ invitation_id: string }[]>();
    if (usages.error) throw new Error(usages.error.message);
    for (const u of usages.data ?? []) compte.set(u.invitation_id, (compte.get(u.invitation_id) ?? 0) + 1);
  }

  const maintenant = new Date();
  const admins = membres.filter((m) => m.role === "admin").length;
  const lignes: LigneMembre[] = membres.map((m) => {
    const derniere = [...m.utilisations].sort((a, b) => b.used_at.localeCompare(a.used_at))[0]?.invitation ?? null;
    const statut = derniere ? statutInvitation(derniere, maintenant, compte.get(derniere.id) ?? 0) : null;
    const type = derniere ? typeInvitation(derniere) : null;
    return {
      userId: m.user_id,
      nom: m.display_name,
      role: roleLabel(m.role),
      arrivee: dateCourte(m.created_at),
      code: derniere && statut ? (type === "nominative" ? "invitation nominative" : codeAffiche(derniere.code, statut)) : null,
      // Ni soi-même, ni le dernier admin (la base le vérifie aussi).
      retirable: m.user_id !== session.membership.user_id && !(m.role === "admin" && admins <= 1),
      // Code collectif encore actif : proposer de le révoquer en même temps.
      codeCollectifActif: derniere && type === "collectif" && statut === "active" ? { id: derniere.id, code: derniere.code ?? "" } : null,
    };
  });

  return (
    <>
      <h1 className="font-display text-[30px] leading-[1.1] font-extrabold tracking-[-0.02em] sm:text-[40px]">Membres</h1>
      <p className="text-sm text-muted-foreground">
        {lignes.length} membre{lignes.length > 1 ? "s" : ""}. Un membre retiré garde son compte mais ne fait plus partie du CSE ; il ne
        peut revenir que par une nouvelle invitation nominative.
      </p>
      <MembresAdmin lignes={lignes} />
    </>
  );
}
