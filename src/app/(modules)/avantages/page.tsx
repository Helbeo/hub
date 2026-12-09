// /avantages (migration 26) : tous les avantages valables du CSE, rangés par catégorie
// (réductions, billetterie, loisirs et voyages, bons plans). Lecture sous RLS, filtrée sur
// le CSE ; tout le contenu est produit après exigerModule("avantages").
import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { CarteAvantage, IconeAvantages } from "@/components/avantages/carte-avantage";
import { avantagesValables } from "@/lib/avantages";
import { parCategorie } from "@/lib/avantages-regles";
import { motsClient } from "@/lib/clients-regles";
import { exigerModule } from "@/lib/modules";
import { Squelette } from "@/components/squelette";

export default function PageAvantages() {
  return (
    <Suspense fallback={<Squelette />}>
      <Contenu />
    </Suspense>
  );
}

async function Contenu() {
  const session = await exigerModule("avantages");
  const mots = motsClient(session.tenant.kind);
  const groupes = parCategorie(await avantagesValables(session));
  const admin = session.membership.role === "admin";

  return (
    <>
      <Link href="/" className="flex items-center gap-1.5 self-start text-sm text-hub-text-2 underline-offset-4 hover:underline">
        <ArrowLeft aria-hidden className="size-4" />
        Accueil
      </Link>
      <section className="flex flex-col gap-3 rounded-hub-card border border-hub-line bg-hub-surface p-6 shadow-hub sm:p-8">
        <div className="flex items-center gap-4">
          <IconeAvantages className="size-14 [&_svg]:size-7" />
          <h1 className="font-display text-[30px] leading-[1.1] font-extrabold tracking-[-0.02em] text-hub-text sm:text-[36px]">Mes avantages</h1>
        </div>
        <p className="text-base text-hub-text-2">
          Les réductions, la billetterie et les bons plans proposés par {mots.le}.
        </p>
        {admin ? (
          <Link href="/admin/avantages" className="self-start text-sm font-medium text-hub-mint-text underline-offset-4 hover:underline">
            Gérer les avantages
          </Link>
        ) : null}
      </section>

      {groupes.length === 0 ? (
        <p className="rounded-hub-card border border-dashed border-hub-line-strong bg-hub-surface p-5 text-sm text-hub-text-2">
          Aucun avantage publié pour le moment. Revenez bientôt !
        </p>
      ) : (
        <>
          <nav aria-label="Catégories" className="flex flex-wrap gap-2">
            {groupes.map((g) => (
              <a
                key={g.code}
                href={`#${g.code}`}
                className="rounded-kl-pill border border-hub-line bg-hub-surface px-3 py-1.5 text-sm font-medium text-hub-text-2 hover:border-mod-avantages hover:bg-mod-avantages-soft hover:text-mod-avantages-text"
              >
                {g.libelle} <span className="text-hub-muted">· {g.avantages.length}</span>
              </a>
            ))}
          </nav>
          {groupes.map((g) => (
            <section key={g.code} id={g.code} aria-labelledby={`titre-${g.code}`} className="flex scroll-mt-6 flex-col gap-4" data-testid="categorie">
              <h2 id={`titre-${g.code}`} className="font-display text-[22px] leading-[1.2] font-bold text-hub-text">{g.libelle}</h2>
              <ul className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
                {g.avantages.map((a) => (
                  <CarteAvantage key={a.id} avantage={a} />
                ))}
              </ul>
            </section>
          ))}
        </>
      )}
    </>
  );
}
