/** Les pictogrammes de la telecommande, traces au meme trait. */
const TRACES = {
  tele: "M3 5h18v12H3zM8 21h8",
  telecommande: "M9 2.500h6a2 2 0 0 1 2 2v15a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-15a2 2 0 0 1 2-2zM12 7.500m-1.800 0a1.800 1.800 0 1 0 3.600 0a1.800 1.800 0 1 0-3.600 0M10.200 13.500h.01M13.800 13.500h.01M10.200 17h.01M13.800 17h.01",
  audio: "M4 10v4M8 6.500v11M12 3.500v17M16 7.500v9M20 10.500v3",
  auto: "M13 3L5.500 13.500H12L11 21l7.500-10.500H12z",
  reduire: "M6 9l6 6 6-6",
  agrandir: "M6 15l6-6 6 6",
  arreter: "M7 7h10v10H7z",
  precedent: "M19 5v14L9 12zM5 5v14",
  suivant: "M5 5v14l10-7zM19 5v14",
  lecture: "M7 4.5v15l12-7.5z",
  pause: "M8 5v14M16 5v14",
  recule: "M4 12a8 8 0 1 0 2.6-5.9M4 4v4.6h4.6",
  avance: "M20 12a8 8 0 1 1-2.6-5.9M20 4v4.6h-4.6",
  son: "M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4.2 4.2 0 0 1 0 6M18.2 6.3a8 8 0 0 1 0 11.4",
  muet: "M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5",
  soustitres: "M3 5h18v14H3zM7 11h4M7 15h7M14 11h3",
  retour: "M15 6l-6 6 6 6",
} as const;
const PLEINES = new Set(["lecture", "arreter", "precedent", "suivant"]);

export function Icone({ nom, taille = 22 }: { nom: keyof typeof TRACES; taille?: number }) {
  return (
    <svg width={taille} height={taille} viewBox="0 0 24 24" fill={PLEINES.has(nom) ? "currentColor" : "none"} stroke="currentColor" strokeWidth={nom === "pause" ? 3.4 : 1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0">
      <path d={TRACES[nom]} />
    </svg>
  );
}
