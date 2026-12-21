// Dates et heures affichées en heure de Paris, quel que soit le fuseau du téléphone.

export const PARIS_TZ = "Europe/Paris";

const dateFmt = new Intl.DateTimeFormat("fr-FR", { timeZone: PARIS_TZ, day: "numeric", month: "long", year: "numeric" });
const shortDateFmt = new Intl.DateTimeFormat("fr-FR", { timeZone: PARIS_TZ, day: "2-digit", month: "2-digit", year: "numeric" });
const timeFmt = new Intl.DateTimeFormat("fr-FR", { timeZone: PARIS_TZ, hour: "2-digit", minute: "2-digit" });

const dayFmt = new Intl.DateTimeFormat("fr-FR", { timeZone: PARIS_TZ, weekday: "long", day: "numeric", month: "long" });

/** « Mardi 24 novembre » */
export function formatDayParis(d: Date | string): string {
  const s = dayFmt.format(new Date(d));
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** « 24 novembre 2026 » */
export function formatDateParis(d: Date | string): string {
  return dateFmt.format(new Date(d));
}

/** « 24/11/2026 à 14:05 » */
export function formatDateTimeParis(d: Date | string): string {
  const date = new Date(d);
  return `${shortDateFmt.format(date)} à ${timeFmt.format(date)}`;
}

/** Durée restante lisible : « 7 h 12 », « 12 min », « 45 s ». */
/** « Décembre 2026 » : mois civil, heure de Paris. */
export function formatMonthParis(d: Date | string): string {
  const s = new Intl.DateTimeFormat("fr-FR", { timeZone: PARIS_TZ, month: "long", year: "numeric" }).format(new Date(d));
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function formatRemaining(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h} h ${String(m).padStart(2, "0")}`;
  if (m > 0) return `${m} min`;
  return `${s} s`;
}
