"use client";

// Kollex (K4c, repris de Kollex) : redemande la page au serveur (ex. « Réessayer » quand rien n'est encore disponible).
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

export function RetryButton({ label }: { label: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button variant="outline" size="lg" disabled={pending} onClick={() => start(() => router.refresh())}>
      {label}
    </Button>
  );
}
