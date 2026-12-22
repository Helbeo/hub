// /kollex/profil/lots (K4c) : mes lots gagnés avec le ticket d'or, repris de Kollex. Seuls mes
// gains sont lisibles (RLS), lecture filtrée sur le CSE et le compte de la session. Images des
// lots : bucket privé, lien temporaire.
import { Suspense } from "react";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { MyLots, type MyLot } from "@/components/kollex/game/my-lots";
import { ScreenTitle } from "@/components/kollex/ui/typography";
import { buttonVariants } from "@/components/ui/button";
import { Squelette } from "@/components/squelette";
import { BUCKET_LOTS } from "@/lib/kollex/game-data";
import { T } from "@/lib/kollex/textes";
import { exigerModule } from "@/lib/modules";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

type Row = {
  id: string;
  status: MyLot["status"];
  created_at: string;
  claimed_at: string | null;
  delivered_at: string | null;
  gold_tickets: { name: string; description: string | null; image_path: string | null } | null;
};

async function LotsContent() {
  const session = await exigerModule("kollex");
  const supabase = await createClient();
  const { data, error } = await supabase
    .schema("kollex")
    .from("gold_ticket_wins")
    .select("id, status, created_at, claimed_at, delivered_at, gold_tickets(name, description, image_path)")
    .eq("org_id", session.membership.org_id)
    .eq("user_id", session.membership.user_id)
    .order("created_at", { ascending: false })
    .returns<Row[]>();
  if (error) return <p role="alert" className="text-sm font-medium text-kl-danger">{T.commun.erreurReseau}</p>;
  const rows = data ?? [];
  const paths = rows.flatMap((r) => (r.gold_tickets?.image_path ? [r.gold_tickets.image_path] : []));
  const signed = paths.length ? ((await supabase.storage.from(BUCKET_LOTS).createSignedUrls(paths, 3600)).data ?? []) : [];
  const urls = new Map(signed.map((s) => [s.path, s.signedUrl]));
  const lots: MyLot[] = rows.map((r) => ({
    id: r.id,
    status: r.status,
    created_at: r.created_at,
    claimed_at: r.claimed_at,
    delivered_at: r.delivered_at,
    name: r.gold_tickets?.name ?? T.paquet.ticketOr,
    description: r.gold_tickets?.description ?? null,
    image_url: r.gold_tickets?.image_path ? (urls.get(r.gold_tickets.image_path) ?? null) : null,
  }));
  return <MyLots lots={lots} />;
}

export default function PageMesLots() {
  return (
    <section className="mx-auto flex w-full max-w-md flex-col gap-4 lg:max-w-2xl">
      <Link href="/kollex/profil" className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "-ml-3 w-fit")}>
        <ChevronLeft aria-hidden />
        {T.nav.profil}
      </Link>
      <ScreenTitle>{T.lots.titre}</ScreenTitle>
      <p className="text-kl-text-2">{T.lots.intro}</p>
      <Suspense fallback={<Squelette forme="liste" />}>
        <LotsContent />
      </Suspense>
    </section>
  );
}
