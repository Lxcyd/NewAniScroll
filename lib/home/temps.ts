/** Les durees et les dates de l'accueil, dans la langue du site. */
const JOUR = 86_400_000;
const minuit = (t: number) => new Date(t).setHours(0, 0, 0, 0);

/** 312 -> « 5 h 12 » / « 5h 12m ». */
export function duree(min: number, l: string): string {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  if (!h) return `${m} min`;
  if (!l.startsWith("fr")) return m ? `${h}h ${m}m` : `${h}h`;
  return m ? `${h} h ${String(m).padStart(2, "0")}` : `${h} h`;
}
/** « il y a 5 h », « hier », « il y a 3 jours ». */
export function ilYA(t: number, maintenant: number, l: string): string {
  const f = new Intl.RelativeTimeFormat(l, { numeric: "auto" });
  const min = Math.max(1, Math.round((maintenant - t) / 60_000));
  if (min < 60) return f.format(-min, "minute");
  const jours = Math.round((minuit(maintenant) - minuit(t)) / JOUR);
  return jours < 1 ? f.format(-Math.floor(min / 60), "hour") : f.format(-jours, "day");
}
export const heure = (t: number, l: string) => new Date(t).toLocaleTimeString(l, { hour: "numeric", minute: "2-digit" });
export const jourMois = (t: number, l: string) => new Date(t).toLocaleDateString(l, { day: "numeric", month: "long" });
