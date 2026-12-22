// /kollex/admin/lancement (K5a) : liste de vérification puis lancement définitif du jeu,
// repris de Kollex. La base revérifie tout (launch_game) et prévient les membres.
// Visite guidée avec ?visite=1 (lien de l'écran d'attente de l'admin).
import { Suspense } from "react";
import { CheckCircle2, CircleAlert, Rocket } from "lucide-react";
import { classeTitre } from "@/components/ecran-cse";
import { LaunchButton } from "@/components/kollex/admin/launch-button";
import { VisiteLancement } from "@/components/kollex/admin/visite-lancement";
import { Squelette } from "@/components/squelette";
import { exigerAdminKollex, lireEtatJeu } from "@/lib/kollex/admin";
import { getRarities } from "@/lib/kollex/game-data";
import { formatDateTimeParis } from "@/lib/kollex/paris-time";
import { T } from "@/lib/kollex/textes";
import { exigerModule } from "@/lib/modules";

function Ligne({ ok, label, value }: { ok: boolean; label: string; value: string }) {
  return (
    <li className="flex items-start gap-3 px-4 py-3" data-ok={ok}>
      {ok ? <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-kl-text" aria-hidden /> : <CircleAlert className="mt-0.5 size-5 shrink-0 text-kx-or-texte" aria-hidden />}
      <span className="flex flex-col">
        <span className="text-sm font-medium">{label}</span>
        <span className="text-xs text-kl-muted">{value}</span>
      </span>
    </li>
  );
}

async function Contenu() {
  const session = exigerAdminKollex(await exigerModule("kollex"));
  const [etat, rarities] = await Promise.all([lireEtatJeu(session), getRarities()]);

  if (etat.launchedAt) {
    return (
      <div className="flex w-full max-w-md flex-col items-center gap-3 py-8 text-center" data-testid="launched">
        <Rocket className="size-12 text-kx-or-texte" aria-hidden />
        <h1 className={classeTitre}>{T.lancement.lance(formatDateTimeParis(etat.launchedAt))}</h1>
        <p className="text-sm text-kl-muted">{T.lancement.lanceTexte}</p>
      </div>
    );
  }

  return (
    <div className="flex w-full max-w-2xl flex-col gap-5" data-testid="launch-page">
      <header className="flex flex-col gap-1" data-visite="lancement-intro">
        <h1 className={classeTitre}>{T.lancement.titre}</h1>
        <p className="text-sm text-kl-muted">{T.lancement.intro}</p>
      </header>
      <section className="flex flex-col gap-2" data-visite="lancement-verifications">
        <h2 className="text-[13px] font-semibold tracking-[0.14em] text-kl-muted uppercase">{T.lancement.verifications}</h2>
        <ul className="flex flex-col divide-y rounded-kl-panel bg-kl-surface" data-testid="checklist">
          <Ligne
            ok={etat.collectionDeBase}
            label={T.lancement.collection}
            value={etat.collectionDeBase ? T.lancement.collectionOk : "Absente : elle est créée quand Kollex est activé pour le CSE. Contactez l'équipe de la plateforme."}
          />
          <Ligne
            ok={etat.totalTirables > 0}
            label={T.lancement.tirables}
            value={`${T.lancement.tirablesParRarete(etat.totalTirables)} · ${rarities.map((r) => `${r.symbol} ${r.name} ${etat.tirables.get(r.id) ?? 0}`).join(" · ")}`}
          />
          <Ligne ok={etat.membres > 1} label="Membres du CSE" value={etat.membres > 1 ? String(etat.membres) : T.lancement.aucunJoueur} />
        </ul>
      </section>
      <div data-visite="lancement-bouton">
        <LaunchButton disabled={!etat.collectionDeBase || etat.totalTirables === 0} />
      </div>
      <VisiteLancement />
    </div>
  );
}

export default function PageLancement() {
  return (
    <Suspense fallback={<Squelette />}>
      <Contenu />
    </Suspense>
  );
}
