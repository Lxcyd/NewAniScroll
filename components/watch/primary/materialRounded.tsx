/* Icones Google Material Symbols Rounded (Apache 2.0, jeu
   `@material-symbols/svg-400`, variante pleine) : dessins officiels, en ligne
   pour ne rien telecharger pendant la lecture. */
const D = {
  play: "M320-258v-450q0-14 9-22t21-8q4 0 8 1t8 3l354 226q7 5 10.5 11t3.5 14q0 8-3.5 14T720-458L366-232q-4 2-8 3t-8 1q-12 0-21-8t-9-22Z",
  pause: "M615-200q-24.75 0-42.37-17.63Q555-235.25 555-260v-440q0-24.75 17.63-42.38Q590.25-760 615-760h55q24.75 0 42.38 17.62Q730-724.75 730-700v440q0 24.75-17.62 42.37Q694.75-200 670-200h-55Zm-325 0q-24.75 0-42.37-17.63Q230-235.25 230-260v-440q0-24.75 17.63-42.38Q265.25-760 290-760h55q24.75 0 42.38 17.62Q405-724.75 405-700v440q0 24.75-17.62 42.37Q369.75-200 345-200h-55Z",
  replay: "M339.5-108Q274-136 225-185t-77-114.5Q120-365 120-440q0-13 8.5-21.5T150-470q13 0 21.5 8.5T180-440q0 125 87.5 212.5T480-140q125 0 212.5-87.5T780-440q0-125-85-212.5T485-740h-22l52 52q9 9 9 21t-9 21q-9 9-21 9t-21-9L368-751q-9-9-9-21t9-21l106-106q8-8 20.5-8t20.5 8q8 8 8 20.5t-8 20.5l-58 58h23q75 0 140.5 28T735-695q49 49 77 114.5T840-440q0 75-28 140.5T735-185q-49 49-114.5 77T480-80q-75 0-140.5-28Z",
  rewind: "M807-273 544-455q-7-5-10-11.5t-3-13.5q0-7 3-13.5t10-11.5l263-182q4-3 8-4.5t9-1.5q12 0 21 8t9 22v366q0 14-9 22t-21 8q-5 0-9-1.5t-8-4.5Zm-402 0L142-455q-7-5-10-11.5t-3-13.5q0-7 3-13.5t10-11.5l263-182q4-3 8-4.5t9-1.5q12 0 21 8t9 22v366q0 14-9 22t-21 8q-5 0-9-1.5t-8-4.5Z",
  forward: "M104-297v-366q0-14 9-22t21-8q5 0 9 1.5t8 4.5l263 182q7 5 10 11.5t3 13.5q0 7-3 13.5T414-455L151-273q-4 3-8 4.5t-9 1.5q-12 0-21-8t-9-22Zm407 0v-366q0-14 9-22t21-8q5 0 9 1.5t8 4.5l263 182q7 5 10 11.5t3 13.5q0 7-3 13.5T821-455L558-273q-4 3-8 4.5t-9 1.5q-12 0-21-8t-9-22Z",
  down: "M469-358q-5-2-10-7L261-563q-9-9-8.5-21.5T262-606q9-9 21.5-9t21.5 9l175 176 176-176q9-9 21-8.5t21 9.5q9 9 9 21.5t-9 21.5L501-365q-5 5-10 7t-11 2q-6 0-11-2Z",
} as const;

export type RoundedName = keyof typeof D;

export function Rounded({ name, className }: { name: RoundedName; className?: string }) {
  return (
    <svg viewBox="0 -960 960 960" fill="currentColor" className={className} aria-hidden>
      <path d={D[name]} />
    </svg>
  );
}

/** Reculer / avancer : la fleche ronde de Material, avec NOS secondes au milieu
 *  (les dessins `replay_5` et `replay_10` ne couvrent pas les autres reglages). */
export function RoundedJump({ side, seconds, className }: { side: -1 | 1; seconds: number; className?: string }) {
  return (
    <svg viewBox="0 -960 960 960" fill="currentColor" className={className} aria-hidden>
      <path d={D.replay} transform={side > 0 ? "translate(960 0) scale(-1 1)" : undefined} />
      <text x="480" y="-345" textAnchor="middle" fontSize="270" fontWeight="700" fontFamily="var(--font-karla, Karla), system-ui, sans-serif">
        {seconds}
      </text>
    </svg>
  );
}
