// /kollex/admin/badges (K5b, repris de Kollex) : badges du CSE (création, attribution,
// désactivation) ; badges de la plateforme en lecture.
import { Suspense } from "react";
import { classeTitre } from "@/components/ecran-cse";
import { Squelette } from "@/components/squelette";
import { exigerAdminKollex } from "@/lib/kollex/admin";
import { exigerModule } from "@/lib/modules";
import { BadgeAdminList, type AdminBadge, type BadgePlayer } from "@/components/kollex/admin/badge-admin-list";
import { BadgeCreateForm, type BadgeFormCard } from "@/components/kollex/admin/badge-create-form";
import { describeCondition, type BadgeCondition } from "@/lib/kollex/badge-conditions";
import { getRarities } from "@/lib/kollex/game-data";
import { createClient } from "@/lib/supabase/server";
import { T } from "@/lib/kollex/textes";

type RawBadge = Omit<AdminBadge, "condition_text"> & { condition: BadgeCondition };
type Data = { badges: RawBadge[]; players: BadgePlayer[]; categories: string[]; cards: (BadgeFormCard & { rarity_id: number })[] };

async function BadgesContent() {
  exigerAdminKollex(await exigerModule("kollex"));
  const supabase = await createClient();
  const [{ data, error }, rarities] = await Promise.all([supabase.schema("kollex").rpc("get_admin_badges"), getRarities()]);
  if (error) return <p role="alert" className="text-sm text-kl-danger">{error.message}</p>;
  const d = data as Data;
  // Badges de la plateforme : leur description dit déjà la condition.
  const badges: AdminBadge[] = d.badges.map(({ condition, ...b }) => ({
    ...b,
    condition_text: b.scope === "platform" && b.description ? null : describeCondition(condition, { rarities, cards: d.cards }),
  }));
  const mine = badges.filter((b) => b.scope === "org");
  const platform = badges.filter((b) => b.scope === "platform");

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col lg:mx-0 lg:max-w-3xl gap-5">
      <header className="flex flex-col gap-1">
        <h1 className={classeTitre}>{T.badgesAdmin.titre}</h1>
        <p className="text-sm text-kl-muted">{T.badgesAdmin.intro}</p>
      </header>
      <BadgeCreateForm rarities={rarities} categories={[...d.categories].sort((a, b) => a.localeCompare(b, "fr"))} cards={d.cards} />
      <section className="flex flex-col gap-2" data-testid="org-badges">
        <h2 className="text-[13px] font-semibold tracking-[0.14em] text-kl-muted uppercase">{T.badgesAdmin.duCse}</h2>
        {mine.length === 0 ? <p className="text-sm text-kl-muted">{T.badgesAdmin.aucun}</p> : <BadgeAdminList badges={mine} players={d.players} />}
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="text-[13px] font-semibold tracking-[0.14em] text-kl-muted uppercase">{T.badgesAdmin.plateforme}</h2>
        <p className="text-xs text-kl-muted">{T.badgesAdmin.plateformeAide}</p>
        <BadgeAdminList badges={platform} players={d.players} />
      </section>
    </div>
  );
}

export default function AdminBadgesPage() {
  return (
    <Suspense fallback={<Squelette />}>
      <BadgesContent />
    </Suspense>
  );
}
