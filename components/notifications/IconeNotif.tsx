import type { Geste } from "@/lib/notifications/textes";
import type { Genre, Notif } from "@/lib/notifications/types";

/** L'icone d'un bouton de carte (29/12/2026, Luc) : ce que le bouton fait, pas le genre de la carte. */
const TRAITS = {
  oui: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  non: <path d="M6 6l12 12M18 6 6 18" />,
  plus: <path d="M12 5v14M5 12h14" />,
  oeil: <><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" /><circle cx="12" cy="12" r="2.8" /></>,
  ami: <><circle cx="12" cy="8" r="3.8" /><path d="M4.5 20a7.5 7.5 0 0 1 15 0" /></>,
  cloche: <path d="M6 16.5V11a6 6 0 1 1 12 0v5.5l1.5 2h-15zM10 21h4" />,
  lire: <path d="M8 5.6v12.8l10.4-6.4z" fill="currentColor" />,
};
const GESTES: Record<Geste, keyof typeof TRAITS> = { accepte: "oui", refuse: "non", liste: "plus" };
/** Les cartes dont le bouton dit « Voir » ; toutes les autres lancent un episode. */
const AUTRES: Partial<Record<Genre, keyof typeof TRAITS>> = {
  report: "oeil", "suite-date": "oeil", derive: "oeil", "bande-annonce": "oeil", "resume-soir": "oeil", "resume-semaine": "oeil",
  "ami-accepte": "ami", bienvenue: "cloche",
};

export default function IconeNotif({ n, geste }: { n: Notif; geste?: Geste }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="h-[15px] w-[15px] shrink-0" aria-hidden="true">
      {TRAITS[geste ? GESTES[geste] : AUTRES[n.genre] ?? "lire"]}
    </svg>
  );
}
