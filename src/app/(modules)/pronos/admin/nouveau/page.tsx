// /pronos/admin/nouveau (P5a) : création d'un concours en brouillon (pronos.create_contest).
// Sur une compétition du catalogue, tous ses matchs deviennent des questions (décision de
// Lucas, P3). Rien n'est visible des membres avant l'ouverture.
import { Suspense } from "react";
import Link from "next/link";
import { classeBoutonSecondaire, classeTitre } from "@/components/ecran-cse";
import { FormulaireNouveau } from "@/components/pronos-admin/formulaires";
import { dateLongue } from "@/lib/invitations";
import { exigerModule } from "@/lib/modules";
import { exigerAdminPronos, lireCompetitions } from "@/lib/pronos-admin";
import { Squelette } from "@/components/squelette";

export default function PageNouveauConcours() {
  return (
    <Suspense fallback={<Squelette forme="formulaire" />}>
      <Contenu />
    </Suspense>
  );
}

async function Contenu() {
  exigerAdminPronos(await exigerModule("pronos"));
  const competitions = await lireCompetitions();
  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className={classeTitre}>Nouveau concours</h1>
        <p className="text-sm text-kl-text-2">Créé en brouillon : vous réglez le barème et le règlement avant de l&apos;ouvrir aux membres.</p>
      </div>
      <FormulaireNouveau
        competitions={competitions.map((c) => ({ id: c.id, libelle: `${c.name} (${c.season}) · jusqu'au ${dateLongue(c.ends_at)}` }))}
      />
      <Link href="/pronos/admin" className={classeBoutonSecondaire}>Retour aux concours</Link>
    </section>
  );
}
