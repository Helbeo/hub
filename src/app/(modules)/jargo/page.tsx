// /jargo (J1) : page provisoire, derrière la garde du module. L'écran de jeu
// (grille, clavier) viendra ensuite et appellera jargo.get_today / jargo.submit_guess.
import { Suspense } from "react";
import Link from "next/link";
import { classeBoutonSecondaire, classeTitre } from "@/components/ecran-cse";
import { exigerModule } from "@/lib/modules";

export default function PageJargo() {
  return (
    <Suspense fallback={<p className="text-center text-sm text-muted-foreground">Chargement…</p>}>
      <Contenu />
    </Suspense>
  );
}

async function Contenu() {
  await exigerModule("jargo");
  return (
    <section className="flex flex-col gap-4 text-center" data-testid="module-jargo">
      <h1 className={classeTitre}>JARGO — bientôt disponible</h1>
      <p className="text-sm text-muted-foreground">Le mot du jour à deviner entre collègues arrive bientôt sur votre CSE.</p>
      <Link href="/" className={classeBoutonSecondaire}>Retour à l&apos;accueil</Link>
    </section>
  );
}
