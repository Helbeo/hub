// /idees (migration 27) : la Boîte à idées du CSE, derrière la garde du module.
// Les idées sont lues par idees.list_ideas() : la base vérifie encore le membre, le CSE
// et le module, et ne renvoie que les idées du CSE de l'appelant (aucune lecture directe
// de table : rien à filtrer ici). Auteur visible de tous (choix de Lucas, 09/12/2026).
import { Suspense } from "react";
import { BoiteIdees } from "@/components/idees/boite-idees";
import { lireListe } from "@/lib/idees-regles";
import { exigerModule } from "@/lib/modules";
import { createClient } from "@/lib/supabase/server";
import { Squelette } from "@/components/squelette";

export default function PageIdees() {
  return (
    <Suspense fallback={<Squelette forme="liste" />}>
      <Contenu />
    </Suspense>
  );
}

async function Contenu() {
  await exigerModule("idees");
  const supabase = await createClient();
  const { data, error } = await supabase.schema("idees").rpc("list_ideas");
  const liste = lireListe(data);
  if (error || !liste) throw new Error(error?.message ?? "Liste d'idées invalide.");
  return <BoiteIdees estAdmin={liste.estAdmin} ideesInitiales={liste.idees} />;
}
