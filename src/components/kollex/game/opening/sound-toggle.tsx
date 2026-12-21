"use client";

// Bouton son de l'ouverture (phase 3.7, étape 4) : visible pendant toute l'ouverture, y compris
// en plein écran. Son activé par défaut ; le choix est mémorisé sur l'appareil.
import { useSyncExternalStore } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isMuted, setMuted, subscribeMuted } from "@/lib/kollex/opening/opening-audio";
import { T } from "@/lib/kollex/textes";

export function SoundToggle() {
  const muted = useSyncExternalStore(subscribeMuted, isMuted, () => false);
  const Icon = muted ? VolumeX : Volume2;
  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={() => setMuted(!muted)}
      aria-pressed={muted}
      aria-label={muted ? T.paquet.activerSon : T.paquet.couperSon}
      data-testid="sound-toggle"
    >
      <Icon className="size-5" aria-hidden />
    </Button>
  );
}
