"use client";

// Liste des badges (admin) : attribution d'un badge manuel à un ou plusieurs
// joueurs, désactivation / réactivation (le badge reste chez ceux qui l'ont).
import { useState } from "react";
import { useRouter } from "next/navigation";
import { awardBadgeAction, badgeHoldersAction, setBadgeActiveAction } from "@/app/(modules)/kollex/admin/actions";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { T } from "@/lib/kollex/textes";
import { BadgeIcon } from "@/components/kollex/ui/badge-icon";

export type AdminBadge = {
  id: string;
  name: string;
  icon: string | null;
  description: string | null;
  kind: "manual" | "auto";
  is_secret: boolean;
  active: boolean;
  scope: "org" | "platform";
  holders: number;
  condition_text: string | null;
};
export type BadgePlayer = { id: string; display_name: string };

function Tag({ className, ...rest }: React.ComponentProps<"span">) {
  return <span className={cn("rounded-kl-pill px-2 py-0.5 text-[12px] font-medium", className)} {...rest} />;
}

export function BadgeAdminList({ badges, players }: { badges: AdminBadge[]; players: BadgePlayer[] }) {
  const router = useRouter();
  const [awarding, setAwarding] = useState<{ id: string; holders: Set<string>; selected: Set<string> } | null>(null);
  const [confirmOff, setConfirmOff] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function openAward(id: string) {
    setError(null);
    setMessage(null);
    setBusy(true);
    const res = await badgeHoldersAction(id);
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setAwarding({ id, holders: new Set(res.holders), selected: new Set() });
  }

  async function award() {
    if (!awarding || awarding.selected.size === 0) return;
    setBusy(true);
    const res = await awardBadgeAction(awarding.id, [...awarding.selected]);
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setAwarding(null);
    setMessage(T.badgesAdmin.attribue(res.awarded));
    if (res.errors.length) setError(res.errors.join(" "));
    router.refresh();
  }

  async function setActive(id: string, active: boolean) {
    setBusy(true);
    setError(null);
    setMessage(null);
    const res = await setBadgeActiveAction(id, active);
    setBusy(false);
    setConfirmOff(null);
    if (!res.ok) return setError(res.error);
    router.refresh();
  }

  function toggle(userId: string) {
    if (!awarding) return;
    const selected = new Set(awarding.selected);
    if (selected.has(userId)) selected.delete(userId);
    else selected.add(userId);
    setAwarding({ ...awarding, selected });
  }

  return (
    <div className="flex flex-col gap-2">
      {message ? <p role="status" className="text-sm text-kl-text" data-testid="badge-list-message">{message}</p> : null}
      {error ? <p role="alert" className="text-sm text-kl-danger" data-testid="badge-list-error">{error}</p> : null}
      <ul className="flex flex-col gap-2">
        {badges.map((b) => (
          <li key={b.id} className={cn("flex flex-col gap-2 rounded-kl-panel bg-kl-surface p-3", !b.active && "border border-dashed border-kl-line-strong bg-transparent")} data-testid="admin-badge" data-name={b.name}>
            <div className="flex items-start gap-3">
              <BadgeIcon icon={b.icon} />
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <p className="font-semibold">{b.name}</p>
                {b.description ? <p className="text-sm text-kl-muted">{b.description}</p> : null}
                {b.condition_text ? <p className="text-xs text-kx-or-texte">{b.condition_text}</p> : null}
                <div className="flex flex-wrap gap-1">
                  <Tag className="bg-kl-surface-2">{b.kind === "manual" ? T.badgesAdmin.tagManuel : T.badgesAdmin.tagAuto}</Tag>
                  {b.is_secret ? <Tag className="bg-kl-surface-2 text-kl-text">{T.badgesAdmin.tagSecret}</Tag> : null}
                  {!b.active ? <Tag className="bg-kl-surface-2 text-kl-muted">{T.badgesAdmin.tagInactif}</Tag> : null}
                  <Tag className="bg-kl-surface-2 text-kx-or-texte" data-testid="badge-holders">{T.badgesAdmin.detenteurs(b.holders)}</Tag>
                </div>
              </div>
            </div>

            {awarding?.id === b.id ? (
              <div className="flex flex-col gap-2 rounded-kl-control border p-3" data-testid="award-panel">
                <p className="text-sm font-medium">{T.badgesAdmin.attribuerTitre(b.name)}</p>
                <ul className="flex max-h-72 flex-col gap-1 overflow-y-auto">
                  {players.map((p) => {
                    const has = awarding.holders.has(p.id);
                    return (
                      <li key={p.id}>
                        <label className={cn("flex items-center gap-3 rounded-kl-control px-2 py-2 text-sm", has ? "text-kl-muted" : "cursor-pointer hover:bg-kl-surface-2")}>
                          <input type="checkbox" disabled={has} checked={has || awarding.selected.has(p.id)} onChange={() => toggle(p.id)} className="size-4 accent-kx-or-texte" aria-label={p.display_name} />
                          <span className="flex-1">{p.display_name}</span>
                          {has ? <span className="text-xs">{T.badgesAdmin.dejaObtenu}</span> : null}
                        </label>
                      </li>
                    );
                  })}
                </ul>
                <div className="flex gap-2">
                  <Button variant="secondary" className="flex-1" disabled={busy || awarding.selected.size === 0} onClick={() => void award()} data-testid="award-submit">
                    {T.badgesAdmin.attribuerA(awarding.selected.size)}
                  </Button>
                  <Button variant="ghost" disabled={busy} onClick={() => setAwarding(null)}>{T.badgesAdmin.fermer}</Button>
                </div>
              </div>
            ) : confirmOff === b.id ? (
              <div role="alertdialog" aria-label={T.badgesAdmin.desactiver} className="flex flex-col gap-2 rounded-kl-control border border-kl-line-strong bg-kl-surface-2 p-3">
                <p className="text-sm">{T.badgesAdmin.confirmerDesactiver}</p>
                <div className="flex gap-2">
                  <Button variant="destructive" className="flex-1" disabled={busy} onClick={() => void setActive(b.id, false)} data-testid="badge-off-confirm">{T.badgesAdmin.oui}</Button>
                  <Button variant="ghost" className="flex-1" disabled={busy} onClick={() => setConfirmOff(null)}>{T.badgesAdmin.non}</Button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {b.kind === "manual" && b.active ? (
                  <Button variant="outline" disabled={busy} onClick={() => void openAward(b.id)} data-testid="badge-award">{T.badgesAdmin.attribuer}</Button>
                ) : null}
                {b.scope === "org" ? (
                  b.active ? (
                    <Button variant="ghost" disabled={busy} onClick={() => setConfirmOff(b.id)} data-testid="badge-off">{T.badgesAdmin.desactiver}</Button>
                  ) : (
                    <Button variant="ghost" disabled={busy} onClick={() => void setActive(b.id, true)} data-testid="badge-on">{T.badgesAdmin.reactiver}</Button>
                  )
                ) : null}
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
