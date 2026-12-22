// /kollex/admin (K5a, refait après la recette K7 du 22/12/2026 : « moche et pas moderne ») :
// tableau de bord du jeu pour l'admin du CSE, dans la DA « Écrin clair » (cadre clair, or de
// Kollex). Bandeau d'état (lancé ou non, appel au lancement), chiffres clés, cartes tirables
// par rareté, accès aux écrans de gestion, dernières actions du journal. L'admin joue aussi.
import { Suspense } from "react";
import Link from "next/link";
import {
  Award,
  BookOpen,
  ChevronRight,
  Flag,
  Gift,
  Layers,
  type LucideIcon,
  Repeat,
  Rocket,
  ScrollText,
  Settings2,
  Sparkles,
  Ticket,
  UserPlus,
  Users,
} from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Squelette } from "@/components/squelette";
import { RarityBreakdown } from "@/components/kollex/ui/progress-bar";
import { exigerAdminKollex, lireEtatJeu, lireJournal } from "@/lib/kollex/admin";
import { describeAudit, type AuditNames } from "@/lib/kollex/audit";
import { getRarities } from "@/lib/kollex/game-data";
import { formatDateParis, formatDateTimeParis } from "@/lib/kollex/paris-time";
import { T } from "@/lib/kollex/textes";
import { exigerModule } from "@/lib/modules";
import { cn } from "@/lib/utils";

const PANNEAU = "rounded-hub-card border border-hub-line bg-hub-surface shadow-hub";

type Acces = { href: string; titre: string; texte: string; icone: LucideIcon };

const ACCES: Acces[] = [
  { href: "/kollex/admin/catalogue", titre: T.tableau.acces.catalogue.titre, texte: T.tableau.acces.catalogue.texte, icone: BookOpen },
  { href: "/kollex/admin/cadeaux", titre: T.tableau.acces.cadeaux.titre, texte: T.tableau.acces.cadeaux.texte, icone: Gift },
  { href: "/kollex/admin/tickets-or", titre: T.tableau.acces.ticketsOr.titre, texte: T.tableau.acces.ticketsOr.texte, icone: Ticket },
  { href: "/kollex/admin/badges", titre: T.tableau.acces.badges.titre, texte: T.tableau.acces.badges.texte, icone: Award },
  { href: "/kollex/admin/reglages", titre: T.tableau.acces.reglages.titre, texte: T.tableau.acces.reglages.texte, icone: Settings2 },
  { href: "/admin/invitations", titre: T.tableau.acces.membres.titre, texte: T.tableau.acces.membres.texte, icone: UserPlus },
  { href: "/kollex/admin/journal", titre: T.tableau.acces.journal.titre, texte: T.tableau.acces.journal.texte, icone: ScrollText },
  { href: "/kollex/admin/signaler", titre: T.tableau.acces.signaler.titre, texte: T.tableau.acces.signaler.texte, icone: Flag },
];

function Chiffre({ icone: Icone, valeur, libelle, testid }: { icone: LucideIcon; valeur: string; libelle: string; testid: string }) {
  return (
    <div className={cn(PANNEAU, "flex flex-col gap-3 p-4")} data-testid={testid}>
      <span className="grid size-9 place-items-center rounded-kl-control bg-kx-or-doux text-kx-or-texte">
        <Icone aria-hidden className="size-[18px]" />
      </span>
      <span className="flex flex-col">
        <span className="font-display text-2xl leading-tight font-extrabold tabular">{valeur}</span>
        <span className="text-[13px] text-kl-muted">{libelle}</span>
      </span>
    </div>
  );
}

function Titre({ children, lien }: { children: React.ReactNode; lien?: { href: string; libelle: string } }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <h2 className="text-[13px] font-semibold tracking-[0.14em] text-kl-muted uppercase">{children}</h2>
      {lien ? (
        <Link href={lien.href} className="text-sm font-medium text-kx-or-texte underline-offset-4 hover:underline">
          {lien.libelle}
        </Link>
      ) : null}
    </div>
  );
}

async function Contenu() {
  const session = exigerAdminKollex(await exigerModule("kollex"));
  const [etat, rarities, journal] = await Promise.all([
    lireEtatJeu(session),
    getRarities(),
    lireJournal(session, { action: "", du: "", au: "", page: 0 }),
  ]);
  const lance = etat.launchedAt !== null;
  const recents = journal?.lignes.slice(0, 4) ?? [];
  const noms = journal?.noms;
  const names: AuditNames = {
    user: (id) => (typeof id === "string" && noms?.membres.get(id)) || T.journal.compteSupprime,
    card: (id) => (typeof id === "string" && noms?.cartes.get(id)) || "?",
    badge: (id) => (typeof id === "string" && noms?.badges.get(id)) || "?",
    ticket: (id) => (typeof id === "string" && noms?.lots.get(id)) || "?",
    date: (iso) => (typeof iso === "string" ? formatDateParis(iso) : ""),
  };

  return (
    <div className="flex w-full flex-col gap-8" data-testid="kollex-admin">
      {/* Bandeau : état du jeu et action principale. */}
      <section className={cn(PANNEAU, "relative overflow-hidden p-6 sm:p-8")}>
        <span aria-hidden className="absolute inset-x-0 top-0 h-1 bg-kx-or" />
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-4">
            <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-kx-or-doux text-kx-or-texte">
              <Sparkles aria-hidden className="size-7" />
            </span>
            <div className="flex flex-col gap-2">
              <h1 className="font-display text-[28px] leading-[1.1] font-extrabold tracking-[-0.02em] sm:text-[32px]">{T.tableau.titre}</h1>
              <p
                data-testid="launch-state"
                className={cn(
                  "inline-flex w-fit items-center gap-2 rounded-kl-pill px-3 py-1 text-[13px] font-semibold",
                  lance ? "bg-kl-surface-2 text-kl-text-2" : "bg-kx-or text-kx-sur-or",
                )}
              >
                <span aria-hidden className={cn("size-2 rounded-kl-pill", lance ? "bg-kx-or" : "bg-kx-sur-or")} />
                {lance ? T.admin.etatLance(formatDateParis(etat.launchedAt!)) : T.admin.etatNonLance}
              </p>
              <p className="max-w-md text-[15px] text-kl-text-2">{lance ? T.tableau.texteLance : T.tableau.texteNonLance}</p>
            </div>
          </div>
          <div className="flex flex-col gap-2 sm:items-end">
            {lance ? null : (
              <Link href="/kollex/admin/lancement?visite=1" className={cn(buttonVariants({ size: "lg" }), "h-12 gap-2 whitespace-nowrap")} data-testid="link-launch">
                <Rocket aria-hidden className="size-4" />
                {T.admin.raccourciLancement}
              </Link>
            )}
            <Link href="/kollex" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-12 gap-2 whitespace-nowrap")}>
              <Layers aria-hidden className="size-4" />
              {T.tableau.jouer}
            </Link>
          </div>
        </div>
      </section>

      {/* Chiffres clés. */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Chiffre icone={Users} valeur={String(etat.membres)} libelle={etat.membres > 1 ? T.tableau.membres : T.tableau.membre} testid="stat-membres" />
        <Chiffre icone={BookOpen} valeur={String(etat.totalTirables)} libelle={etat.totalTirables > 1 ? "cartes tirables" : "carte tirable"} testid="stat-tirables" />
        <Chiffre icone={Repeat} valeur={etat.tradesEnabled ? T.tableau.ouverts : T.tableau.fermes} libelle={T.tableau.echanges} testid="stat-echanges" />
      </section>

      {/* Cartes tirables par rareté. */}
      <section className={cn(PANNEAU, "flex flex-col gap-4 p-5 sm:p-6")}>
        <Titre lien={{ href: "/kollex/admin/catalogue", libelle: T.tableau.gererCatalogue }}>{T.tableau.parRarete}</Titre>
        <RarityBreakdown
          parts={rarities.map((r) => ({ rarity: r, count: etat.tirables.get(r.id) ?? 0 }))}
          total={etat.totalTirables}
          label={T.tableau.parRarete}
          className="h-3"
        />
        <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
          {rarities.map((r) => (
            <li key={r.id} className="flex items-baseline gap-1.5">
              <span aria-hidden className="text-kl-muted">{r.symbol}</span>
              <span className="text-kl-text-2">{r.name}</span>
              <span className="font-semibold tabular">{etat.tirables.get(r.id) ?? 0}</span>
            </li>
          ))}
        </ul>
      </section>

      {/* Gestion du jeu. */}
      <section className="flex flex-col gap-3">
        <Titre>{T.tableau.gerer}</Titre>
        <ul className="grid gap-3 sm:grid-cols-2">
          {ACCES.map(({ href, titre, texte, icone: Icone }) => (
            <li key={href}>
              <Link
                href={href}
                className={cn(PANNEAU, "group flex h-full items-center gap-4 p-4 transition-[box-shadow,border-color] hover:border-kx-or hover:shadow-hub-hover")}
              >
                <span className="grid size-11 shrink-0 place-items-center rounded-kl-control bg-kl-surface-2 text-kl-text-2 transition-colors group-hover:bg-kx-or-doux group-hover:text-kx-or-texte">
                  <Icone aria-hidden className="size-5" />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-semibold">{titre}</span>
                  <span className="text-[13px] text-kl-muted">{texte}</span>
                </span>
                <ChevronRight aria-hidden className="size-5 shrink-0 text-kl-muted transition-transform group-hover:translate-x-0.5" />
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {/* Dernières actions (journal). */}
      <section className="flex flex-col gap-3" data-testid="recent-actions">
        <Titre lien={{ href: "/kollex/admin/journal", libelle: T.tableau.toutLeJournal }}>{T.tableau.dernieres}</Titre>
        {recents.length === 0 ? (
          <p className={cn(PANNEAU, "p-5 text-center text-sm text-kl-muted")}>{T.journal.aucune}</p>
        ) : (
          <ol className={cn(PANNEAU, "flex flex-col divide-y divide-hub-line")}>
            {recents.map((r) => {
              const { title, text } = describeAudit(r.action, r.details, names);
              return (
                <li key={r.id} className="flex items-start justify-between gap-3 px-4 py-3">
                  <span className="flex min-w-0 flex-col">
                    <span className="text-sm font-semibold">{title}</span>
                    {text ? <span className="truncate text-[13px] text-kl-muted">{text}</span> : null}
                  </span>
                  <span className="shrink-0 text-[12px] text-kl-muted">{formatDateTimeParis(r.created_at)}</span>
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </div>
  );
}

export default function PageAdminKollex() {
  return (
    <Suspense fallback={<Squelette />}>
      <Contenu />
    </Suspense>
  );
}
