"use client";

// Création d'un badge du CSE : formulaire simple, sans JSON à écrire.
import { createElement, useState } from "react";
import { useRouter } from "next/navigation";
import { createBadgeAction } from "@/app/(modules)/kollex/admin/actions";
import { Button } from "@/components/ui/button";
import { BADGE_ICONS, CONDITION_TYPES, type ConditionType } from "@/lib/kollex/badge-conditions";
import type { Rarity } from "@/lib/kollex/cards";
import { cn } from "@/lib/utils";
import { T } from "@/lib/kollex/textes";
import { badgeIconFor, badgeIconLabel } from "@/lib/kollex/badge-icons";

export type BadgeFormCard = { id: string; number: string; name: string };

export function BadgeCreateForm({ rarities, categories, cards }: { rarities: Rarity[]; categories: string[]; cards: BadgeFormCard[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [icon, setIcon] = useState(BADGE_ICONS[0]);
  const [description, setDescription] = useState("");
  const [kind, setKind] = useState<"manual" | "auto">("manual");
  const [secret, setSecret] = useState(false);
  const [type, setType] = useState<ConditionType>("distinct_cards");
  const [count, setCount] = useState(10);
  const [rarity, setRarity] = useState("");
  const [category, setCategory] = useState("");
  const [cardId, setCardId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  function condition(): { type: string; value: unknown } {
    switch (type) {
      case "rarity_count":
        return { type, value: { rarity, count } };
      case "category_count":
        return { type, value: { category, count } };
      case "owns_card":
        return { type, value: cardId };
      default:
        return { type, value: count };
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await createBadgeAction({ name, icon, description, kind, condition: kind === "auto" ? condition() : null, isSecret: secret });
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setMessage(T.badgesAdmin.cree(res.awarded));
    setOpen(false);
    setName("");
    setDescription("");
    setSecret(false);
    router.refresh();
  }

  if (!open) {
    return (
      <div className="flex flex-col gap-2">
        <Button  onClick={() => { setOpen(true); setMessage(null); }} data-testid="badge-new">{T.badgesAdmin.creer}</Button>
        {message ? <p role="status" className="text-sm text-kl-text" data-testid="badge-message">{message}</p> : null}
      </div>
    );
  }

  const field = "h-11 rounded-kl-control border bg-kl-surface px-3 text-base";
  const needsCount = type !== "owns_card";
  return (
    <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-3 rounded-kl-panel bg-kl-surface p-4 sm:p-5" data-testid="badge-form">
      <h2 className="font-display text-lg font-bold">{T.badgesAdmin.creer}</h2>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-kl-muted">{T.badgesAdmin.nom}</span>
        <input required minLength={2} maxLength={40} value={name} onChange={(e) => setName(e.target.value)} className={field} name="badge-name" />
      </label>
      <fieldset className="flex flex-col gap-1 text-sm">
        <legend className="mb-1 text-kl-muted">{T.badgesAdmin.icone}</legend>
        <div className="grid grid-cols-7 gap-1.5" role="radiogroup">
          {BADGE_ICONS.map((i) => (
            <button
              key={i}
              type="button"
              role="radio"
              aria-checked={icon === i}
              aria-label={badgeIconLabel(i, T.iconesBadges)}
              title={badgeIconLabel(i, T.iconesBadges)}
              onClick={() => setIcon(i)}
              className={cn("flex h-11 items-center justify-center rounded-kl-control border", icon === i ? "border-kx-or-texte bg-chip-legendary-bg text-kx-or-texte" : "border-transparent bg-kl-surface-2 text-kl-text-2")}
            >
              <BadgeGlyph emoji={i} />
            </button>
          ))}
        </div>
      </fieldset>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-kl-muted">{T.badgesAdmin.description}</span>
        <input maxLength={200} value={description} onChange={(e) => setDescription(e.target.value)} className={field} name="badge-description" />
      </label>

      <fieldset className="flex flex-col gap-2 text-sm">
        <legend className="mb-1 text-kl-muted">{T.badgesAdmin.type}</legend>
        {(["manual", "auto"] as const).map((k) => (
          <label key={k} className={cn("flex cursor-pointer items-start gap-3 rounded-kl-control border p-3", kind === k && "border-kx-or-texte bg-kl-surface-2")}>
            <input type="radio" name="badge-kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="mt-1 size-4 accent-kx-or-texte" />
            <span className="flex flex-col">
              <span className="font-medium">{k === "manual" ? T.badgesAdmin.manuel : T.badgesAdmin.auto}</span>
              <span className="text-xs text-kl-muted">{k === "manual" ? T.badgesAdmin.manuelAide : T.badgesAdmin.autoAide}</span>
            </span>
          </label>
        ))}
      </fieldset>

      {kind === "auto" ? (
        <div className="flex flex-col gap-2 rounded-kl-control bg-kl-surface-2 p-3 text-sm">
          <label className="flex flex-col gap-1">
            <span className="text-kl-muted">{T.badgesAdmin.condition}</span>
            <select value={type} onChange={(e) => setType(e.target.value as ConditionType)} className={field} name="badge-condition">
              {CONDITION_TYPES.map((c) => (
                <option key={c} value={c}>{T.badgesAdmin.conditions[c]}</option>
              ))}
            </select>
          </label>
          {type === "rarity_count" ? (
            <label className="flex flex-col gap-1">
              <span className="text-kl-muted">{T.badgesAdmin.rarete}</span>
              <select required value={rarity} onChange={(e) => setRarity(e.target.value)} className={field} name="badge-rarity">
                <option value="">{T.badgesAdmin.choisir}</option>
                {rarities.map((r) => (
                  <option key={r.code} value={r.code}>{r.symbol} {r.name}</option>
                ))}
              </select>
            </label>
          ) : null}
          {type === "category_count" ? (
            <label className="flex flex-col gap-1">
              <span className="text-kl-muted">{T.badgesAdmin.categorie}</span>
              <select required value={category} onChange={(e) => setCategory(e.target.value)} className={field} name="badge-category">
                <option value="">{T.badgesAdmin.choisir}</option>
                {categories.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </label>
          ) : null}
          {type === "owns_card" ? (
            <label className="flex flex-col gap-1">
              <span className="text-kl-muted">{T.badgesAdmin.carte}</span>
              <select required value={cardId} onChange={(e) => setCardId(e.target.value)} className={field} name="badge-card">
                <option value="">{T.badgesAdmin.choisir}</option>
                {cards.map((c) => (
                  <option key={c.id} value={c.id}>{c.number} — {c.name}</option>
                ))}
              </select>
            </label>
          ) : null}
          {needsCount ? (
            <label className="flex flex-col gap-1">
              <span className="text-kl-muted">
                {type === "collection_percent" ? T.badgesAdmin.pourcentage : type === "login_streak" ? T.badgesAdmin.jours : T.badgesAdmin.nombre}
              </span>
              <input type="number" required min={1} max={type === "collection_percent" ? 100 : 10000} value={count} onChange={(e) => setCount(Number(e.target.value))} className={field} name="badge-count" />
            </label>
          ) : null}
        </div>
      ) : null}

      <label className="flex cursor-pointer items-start gap-3 text-sm">
        <input type="checkbox" checked={secret} onChange={(e) => setSecret(e.target.checked)} className="mt-1 size-4 accent-kx-or-texte" name="badge-secret" />
        <span className="flex flex-col">
          <span className="font-medium">{T.badgesAdmin.secret}</span>
          <span className="text-xs text-kl-muted">{T.badgesAdmin.secretAide}</span>
        </span>
      </label>

      {error ? <p role="alert" className="text-sm text-kl-danger" data-testid="badge-error">{error}</p> : null}
      <div className="flex gap-2">
        <Button type="submit" className="flex-1" disabled={busy} data-testid="badge-submit">{T.badgesAdmin.enregistrer}</Button>
        <Button type="button" variant="ghost" disabled={busy} onClick={() => setOpen(false)}>{T.badgesAdmin.annuler}</Button>
      </div>
    </form>
  );
}

/** Icône au trait d'un émoji de badge (l'émoji reste la valeur enregistrée). */
function BadgeGlyph({ emoji }: { emoji: string }) {
  return createElement(badgeIconFor(emoji), { className: "size-5", "aria-hidden": true });
}
