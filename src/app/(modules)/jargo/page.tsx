// /jargo (J1) : écran de jeu du mot du jour, derrière la garde du module.
// La partie du jour est lue par jargo.get_today() (la base vérifie encore le CSE et le module) ;
// le mot n'arrive dans la page qu'une fois la partie terminée.
// Statistiques : parties du joueur lues dans jargo.games (RLS : CSE de l'appelant et module
// actif ; filtres explicites sur le CSE de la session et sur le joueur, règle de CLAUDE.md).
import { Suspense } from "react";
import { JeuJargo } from "@/components/jargo/jeu-jargo";
import { lireEtat, lireParties } from "@/lib/jargo-regles";
import { exigerModule } from "@/lib/modules";
import { createClient } from "@/lib/supabase/server";
import { Squelette } from "@/components/squelette";

export default function PageJargo() {
  return (
    <Suspense fallback={<Squelette forme="jeu" />}>
      <Contenu />
    </Suspense>
  );
}

async function Contenu() {
  const session = await exigerModule("jargo");
  const supabase = await createClient();
  const [jour, historique] = await Promise.all([
    supabase.schema("jargo").rpc("get_today"),
    supabase
      .schema("jargo")
      .from("games")
      .select("day, status, attempts")
      .eq("org_id", session.membership.org_id)
      .eq("user_id", session.membership.user_id)
      .order("day")
      .returns<unknown[]>(),
  ]);
  const etat = lireEtat(jour.data);
  if (jour.error || !etat) throw new Error(jour.error?.message ?? "État de partie invalide.");
  if (historique.error) throw new Error(historique.error.message);
  return <JeuJargo etatInitial={etat} parties={lireParties(historique.data)} />;
}
