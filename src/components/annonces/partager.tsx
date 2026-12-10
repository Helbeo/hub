"use client";

// « Partager » (migration 29) : lien d'une annonce ou d'une vitrine, sur le sous-domaine du
// CSE (seuls les membres connectés du CSE peuvent l'ouvrir). Partage du téléphone quand il
// existe, sinon copie du lien ; le lien reste affiché pour être copié à la main.
import { useState } from "react";
import { Check, Share2 } from "lucide-react";
import { classePetitBouton } from "@/components/admin/commun";
import { classeChamp } from "@/components/ecran-cse";
import { cn } from "@/lib/utils";

export function BoutonPartager({ chemin, titre, libelle = "Partager" }: { chemin: string; titre: string; libelle?: string }) {
  const [lien, setLien] = useState<string | null>(null);
  const [copie, setCopie] = useState(false);

  async function partager() {
    const adresse = `${window.location.origin}${chemin}`;
    setLien(adresse);
    if (typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches) {
      try {
        await navigator.share({ title: titre, url: adresse });
        return;
      } catch {
        // Partage annulé ou impossible : on copie le lien.
      }
    }
    try {
      await navigator.clipboard.writeText(adresse);
      setCopie(true);
      window.setTimeout(() => setCopie(false), 2500);
    } catch {
      // Presse-papiers indisponible : le lien reste affiché, à copier à la main.
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <button type="button" onClick={() => void partager()} className={cn(classePetitBouton, "self-start")}>
        {copie ? <Check aria-hidden className="size-4" /> : <Share2 aria-hidden className="size-4" />}
        {copie ? "Lien copié" : libelle}
      </button>
      {lien ? (
        <label className="flex flex-col gap-1 text-xs text-kl-muted">
          Lien à envoyer à vos collègues (réservé aux membres de votre CSE)
          <input
            readOnly
            value={lien}
            onFocus={(e) => e.currentTarget.select()}
            className={cn(classeChamp, "h-10 text-sm")}
            data-testid="lien-partage"
          />
        </label>
      ) : null}
    </div>
  );
}
