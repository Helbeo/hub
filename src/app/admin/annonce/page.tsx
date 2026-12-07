// /admin/annonce (migration 21) : message du CSE affiché sur l'accueil, au-dessus de
// « Vos applications ». Lecture sous RLS, filtrée sur le CSE ; écriture par la base
// (actions.ts). Tout le contenu est produit après exigerAdmin().
import { Suspense } from "react";
import { AnnonceAdmin } from "@/components/admin/annonce-admin";
import { exigerAdmin } from "@/lib/espace-admin";
import { dateLongue } from "@/lib/invitations";
import { createClient } from "@/lib/supabase/server";
import { Squelette } from "@/components/squelette";

export default function PageAnnonce() {
  return (
    <Suspense fallback={<Squelette />}>
      <Contenu />
    </Suspense>
  );
}

type Ligne = { message: string; updated_at: string; auteur: { display_name: string } | null };

async function Contenu() {
  const session = await exigerAdmin();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("announcements")
    .select("message, updated_at, auteur:memberships(display_name)")
    .eq("org_id", session.membership.org_id)
    .maybeSingle<Ligne>();
  if (error) throw new Error(error.message);

  return (
    <>
      <h1 className="font-display text-[30px] leading-[1.1] font-extrabold tracking-[-0.02em] sm:text-[40px]">Message du CSE</h1>
      <p className="text-sm text-muted-foreground">
        Ce message s&apos;affiche dans un bandeau sur l&apos;accueil de tous les membres du CSE, au-dessus de « Vos applications ».
        Sans message, le bandeau n&apos;apparaît pas.
      </p>
      <AnnonceAdmin
        actuel={
          data
            ? {
                message: data.message,
                majLe: data.updated_at,
                detail: `Publié le ${dateLongue(data.updated_at)}${data.auteur ? ` par ${data.auteur.display_name}` : ""}.`,
              }
            : null
        }
      />
    </>
  );
}
