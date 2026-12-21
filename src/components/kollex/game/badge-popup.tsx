"use client";

// Pop-up surprise : affiche en grand chaque badge obtenu mais pas encore vu,
// puis le marque « vu » (mark_badge_seen). Une seule fois par badge.
import { useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { markBadgeSeenAction } from "@/app/(modules)/kollex/actions";
import type { UnseenBadge } from "@/lib/kollex/game-data";
import { T } from "@/lib/kollex/textes";
import { BadgeIcon } from "@/components/kollex/ui/badge-icon";
import { Button } from "@/components/ui/button";
import { BADGE_POPUP_FX } from "@/lib/kollex/card-fx";

export function BadgePopup({ badges }: { badges: UnseenBadge[] }) {
  const [queue, setQueue] = useState(badges);
  const [busy, setBusy] = useState(false);
  const current = queue[0];

  async function next() {
    if (!current || busy) return;
    setBusy(true);
    await markBadgeSeenAction(current.badge_id);
    setQueue((q) => q.slice(1));
    setBusy(false);
  }

  return (
    <MotionConfig reducedMotion="user">
    <AnimatePresence>
      {current ? (
        <motion.div
          key={current.badge_id}
          role="dialog"
          aria-modal="true"
          aria-labelledby="badge-popup-title"
          data-testid="badge-popup"
          className="fixed inset-0 z-[60] flex items-center justify-center bg-kl-bg/90 p-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <motion.div
            className="relative flex w-full max-w-xs flex-col items-center gap-4 rounded-kl-panel bg-kl-surface p-6 text-center"
            initial={{ scale: 0.7, y: 30 }}
            animate={{ scale: 1, y: 0 }}
            transition={{ type: "spring", stiffness: 260, damping: 18 }}
          >
            <motion.div
              aria-hidden
              className="pointer-events-none absolute top-0 size-56 -translate-y-1/4 rounded-kl-pill"
              style={{ background: `radial-gradient(circle, ${BADGE_POPUP_FX.glow}, transparent 65%)` }}
              animate={{ scale: [0.9, 1.15, 0.9] }}
              transition={{ repeat: Infinity, duration: 2.4 }}
            />
            <p className="relative text-[13px] font-semibold tracking-[0.14em] text-kx-or-texte uppercase">
              {current.is_secret ? T.badges.secret : T.badges.nouveau}
            </p>
            <motion.span
              className="relative inline-flex"
              aria-hidden
              initial={{ rotate: -20, scale: 0.4 }}
              animate={{ rotate: 0, scale: 1 }}
              transition={{ type: "spring", stiffness: 200, damping: 10, delay: 0.15 }}
            >
              <BadgeIcon icon={current.icon} size="lg" />
            </motion.span>
            <h2 id="badge-popup-title" className="font-display text-[22px] leading-tight font-bold">{current.name}</h2>
            {current.description ? <p className="text-sm text-kl-text-2">{current.description}</p> : null}
            <Button type="button" size="lg" onClick={() => void next()} disabled={busy} data-testid="badge-popup-ok" className="w-full">
              {T.badges.ok}
            </Button>
            {queue.length > 1 ? <p className="text-[13px] text-kl-muted">{T.badges.suivant(queue.length - 1)}</p> : null}
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
    </MotionConfig>
  );
}
