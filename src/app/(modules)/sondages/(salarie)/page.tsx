// /sondages (migration 28) : sondages du CSE pour ses membres. D'abord ceux qui attendent
// mon vote, puis ceux où j'ai voté (encore ouverts), puis les sondages clos et leurs
// résultats. Les admins du CSE ont un lien vers la gestion des sondages.
// Tout est lu après la garde du module, par sondages.get_polls() (la base vérifie le CSE,
// le module et la visibilité des résultats ; jamais qui a voté quoi).
import { Suspense } from "react";
import Link from "next/link";
import { Settings2, Vote } from "lucide-react";
import { CarteSondage } from "@/components/sondages/carte-sondage";
import { classeBoutonSecondaire, classeSection, classeTitre } from "@/components/ecran-cse";
import { majuscule, motsClient } from "@/lib/clients-regles";
import { exigerModule } from "@/lib/modules";
import { estAdminDuCse } from "@/lib/session-state";
import { lireLesSondages } from "@/lib/sondages";
import { trierSondages, type Sondage } from "@/lib/sondages-regles";
import { cn } from "@/lib/utils";
import { Squelette } from "@/components/squelette";

export default function PageSondages() {
  return (
    <Suspense fallback={<Squelette />}>
      <Contenu />
    </Suspense>
  );
}

async function Contenu() {
  const session = await exigerModule("sondages");
  const sondages = await lireLesSondages();
  const { aVoter, votes, clos } = trierSondages(sondages);
  const admin = estAdminDuCse(session);

  return (
    <section className="flex flex-col gap-6" data-testid="module-sondages">
      <div className="flex items-center gap-3">
        <span aria-hidden className="flex size-11 shrink-0 items-center justify-center rounded-[14px] bg-linear-135 from-mod-sondages to-mod-sondages-2 text-mod-sondages-on">
          <Vote className="size-6" />
        </span>
        <h1 className={classeTitre}>Sondages</h1>
      </div>

      {admin ? (
        <Link href="/sondages/admin" className={cn(classeBoutonSecondaire, "h-11 text-sm")}>
          <Settings2 aria-hidden className="size-4" />
          Gérer les sondages
        </Link>
      ) : null}

      {sondages.length === 0 ? (
        <p className="text-sm text-kl-text-2" data-testid="aucun-sondage">
          Aucun sondage pour le moment. {majuscule(motsClient(session.tenant.kind).votre)} vous demandera bientôt votre avis.
        </p>
      ) : null}

      <Groupe titre="À vous de voter" sondages={aVoter} />
      <Groupe titre="Vous avez voté" sondages={votes} />
      <Groupe titre="Sondages terminés" sondages={clos} />
    </section>
  );
}

function Groupe({ titre, sondages }: { titre: string; sondages: Sondage[] }) {
  if (sondages.length === 0) return null;
  return (
    <div className="flex flex-col gap-3">
      <h2 className={classeSection}>{titre}</h2>
      {sondages.map((s) => (
        <CarteSondage key={s.id} sondage={s} />
      ))}
    </div>
  );
}
