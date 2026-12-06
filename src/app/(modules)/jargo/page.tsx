// /jargo (J1) : écran de jeu du mot du jour, derrière la garde du module.
// La partie du jour est lue par jargo.get_today() (la base vérifie encore le CSE et le module) ;
// le mot n'arrive dans la page qu'une fois la partie terminée.
import { Suspense } from "react";
import { JeuJargo } from "@/components/jargo/jeu-jargo";
import { lireEtat } from "@/lib/jargo-regles";
import { exigerModule } from "@/lib/modules";
import { createClient } from "@/lib/supabase/server";

export default function PageJargo() {
  return (
    <Suspense fallback={<p className="text-center text-sm text-muted-foreground">Chargement…</p>}>
      <Contenu />
    </Suspense>
  );
}

async function Contenu() {
  await exigerModule("jargo");
  const supabase = await createClient();
  const { data, error } = await supabase.schema("jargo").rpc("get_today");
  const etat = lireEtat(data);
  if (error || !etat) throw new Error(error?.message ?? "État de partie invalide.");
  return <JeuJargo etatInitial={etat} />;
}
