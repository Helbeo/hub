// /pronos (T6a) : page provisoire, derrière la garde du module.
import { Suspense } from "react";
import Link from "next/link";
import { classeBoutonSecondaire } from "@/components/ecran-cse";
import { exigerModule } from "@/lib/modules";

export default function PagePronos() {
  return (
    <Suspense fallback={<p className="text-center text-sm text-muted-foreground">Chargement…</p>}>
      <Contenu />
    </Suspense>
  );
}

async function Contenu() {
  await exigerModule("pronos");
  return (
    <section className="flex flex-col gap-4 text-center" data-testid="module-pronos">
      <h1 className="text-2xl font-bold tracking-tight">PRONOS — bientôt disponible</h1>
      <p className="text-sm text-muted-foreground">Les pronostics entre collègues arrivent bientôt sur votre CSE.</p>
      <Link href="/" className={classeBoutonSecondaire}>Retour à l&apos;accueil</Link>
    </section>
  );
}
