import { ESSAI, imageEssai } from "./essai";
import type { Notif, Oeuvre } from "./types";

/**
 * DE FAUSSES NOTIFICATIONS, pour essayer la cloche et les alertes (marquees « Test », cle
 * `test:`). Titres tres longs, sans banniere, piles, amis : les cas difficiles. Serveur et
 * outils seulement (tools/notifs/remplis.ts, « Envoyer un essai »).
 */
const m = "https://s4.anilist.co/file/anilistcdn/media/anime/";
const o = (id: number, english: string, romaji: string, affiche: string, banniere?: string): Oeuvre => ({
  id, titre: { english: english || null, romaji }, affiche: `${m}cover/large/${affiche}`, banniere: banniere ? `${m}banner/${banniere}` : null,
});
const OP = o(21, "ONE PIECE", "ONE PIECE", "bx21-ELSYx3yMPcKM.jpg", "21-wf37VakJmZqs.jpg");
const HXH = o(11061, "Hunter x Hunter (2011)", "HUNTER×HUNTER (2011)", "bx11061-y5gsT1hoHuHw.png", "11061-8WkkTZ6duKpq.jpg");
const DEATH = o(1535, "Death Note", "DEATH NOTE", "bx1535-kUgkcrfOrkUM.jpg", "1535.jpg");
const STEINS = o(9253, "Steins;Gate", "Steins;Gate", "bx9253-tIUXF2gfU8Sg.jpg", "n9253-JIhmKgBKsWUN.jpg");
const AOT = o(16498, "Attack on Titan", "Shingeki no Kyojin", "bx16498-buvcRTBx4NSm.jpg", "16498-8jpFCOcDmneX.jpg");
const VIOLET = o(21827, "Violet Evergarden", "Violet Evergarden", "bx21827-ubzq619ZA2E9.png", "21827-ROucgYiiiSpR.jpg");
const ABYSS = o(97986, "Made in Abyss", "Made in Abyss", "bx97986-TQ7dCgbS3y5s.jpg", "97986-C55UnbJKB7ZF.jpg");
const KIMETSU = o(101922, "Demon Slayer: Kimetsu no Yaiba", "Kimetsu no Yaiba", "bx101922-WBsBl0ClmgYL.jpg", "101922-33MtJGsUSxga.jpg");
const JOJO = o(102883, "JoJo's Bizarre Adventure: Golden Wind", "JoJo no Kimyou na Bouken: Ougon no Kaze", "bx102883-S9KzdMJhDswJ.png", "102883-8ffuBLnY5vNR.jpg");
const JJK = o(113415, "JUJUTSU KAISEN", "Jujutsu Kaisen", "bx113415-LHBAeoZDIsnF.jpg", "113415-jQBSkxWAAk83.jpg");
const JJK2 = o(145064, "JUJUTSU KAISEN Season 2", "Jujutsu Kaisen 2nd Season", "bx145064-hSNRJM03pvv1.jpg", "145064-esDtAY2He7sk.jpg");
const KAGUYA = o(125367, "Kaguya-sama: Love is War -Ultra Romantic-", "Kaguya-sama wa Kokurasetai: Ultra Romantic", "bx125367-1yuq9NFcQuLI.png", "125367-hGPJLSNfprO3.jpg");
const CSM = o(127230, "Chainsaw Man", "Chainsaw Man", "bx127230-DdP4vAdssLoz.png", "127230-o8IRwCGVr9KW.jpg");
const BOCCHI = o(130003, "BOCCHI THE ROCK!", "Bocchi the Rock!", "bx130003-HTDmeL4RGeJ4.png", "130003-5F90a7BtsPQN.jpg");
const SPY = o(140960, "SPY x FAMILY", "SPY×FAMILY", "bx140960-Kb6R5nYQfjmP.jpg", "140960-Z7xSvkRxHKfj.jpg");
const MUSHOKU2 = o(166873, "Mushoku Tensei: Jobless Reincarnation Season 2 Part 2", "Mushoku Tensei II: Isekai Ittara Honki Dasu Part 2", "bx166873-xO0BRPkmwFll.png", "166873-GTi5imE5skM2.jpg");
const OSHI = o(150672, "OSHI NO KO", "[Oshi no Ko]", "bx150672-WqmmwZ4nMzAy.png", "150672-ISwoA0eS722H.jpg");
const OSHI2 = o(166531, "OSHI NO KO Season 2", "[Oshi no Ko] 2nd Season", "bx166531-dAL5MsqDHUkj.jpg", "166531-vUu7iDwUkC67.jpg");
const SOLO = o(151807, "Solo Leveling", "Ore dake Level Up na Ken", "bx151807-it355ZgzquUd.png", "151807-37yfQA3ym8PA.jpg");
const SOLO2 = o(176496, "Solo Leveling Season 2 -Arise from the Shadow-", "Ore dake Level Up na Ken: Season 2 - Arise from the Shadow", "bx176496-9BDMjAZGEbq4.png", "176496-5oY4k2NRqlYs.jpg");
const DUNGEON = o(153518, "Delicious in Dungeon", "Dungeon Meshi", "bx153518-IVXPDY5ph3kO.jpg", "153518-7uRvV7SLqmHV.jpg");
const BLUEBOX = o(170942, "Blue Box", "Ao no Hako", "bx170942-KKcLfQzV57nG.jpg", "170942-v2GO5YNO0Q5I.jpg");
const SLIME4 = o(182205, "That Time I Got Reincarnated as a Slime Season 4", "Tensei Shitara Slime Datta Ken 4th Season Part 1 & 2", "bx182205-q2AeO1owuQbO.jpg", "182205-fRUoKv6f2JAq.jpg");
/* Sans banniere chez AniList. */
const COLEUS = o(161802, "That Time I Got Reincarnated as a Slime: Visions of Coleus", "Tensei Shitara Slime Datta Ken: Coleus no Yume", "bx161802-Ra8acfv0cSov.jpg");
const LARMES = o(182206, "That Time I Got Reincarnated as a Slime the Movie: Tears of the Azure Sea", "Tensei Shitara Slime Datta Ken: Soukai no Namida-hen", "bx182206-LcitQfDLsdnC.png");
const MASHLE = o(177704, "MASHLE: MAGIC AND MUSCLES The Tri-Magicathlon Divine Visionary Final Exam Arc", "MASHLE: Sanma Taisou Shinkakusha Saishuu Shiken-hen", "bx177704-f2TBC7j9d7ug.png");
const ALYA = o(181641, "", "Tokidoki Bosotto Rossiya-go de Dereru Tonari no Alya-san Season 2", "bx181641-4BnzXGnA7CJL.jpg");
const FRIEREN = ESSAI.oeuvre!;

type Modele = Omit<Notif, "cle" | "creeLe" | "test">;
const ep = (oeuvre: Oeuvre, n: number, plus: Partial<Modele> = {}): Modele => ({ genre: "episode", oeuvre, ep: n, ...plus });
const ami = (nom: string) => ({ nom, tag: "000000", avatar: null });

/** Une alerte differente a chaque appui sur « Envoyer un essai ». */
const ALERTES: Modele[] = [
  ep(FRIEREN, 8, { langue: "vostfr" }),
  { genre: "suite-debut", oeuvre: SOLO2, avant: SOLO, ep: 1 },
  ep(OP, 1160),
  { genre: "avoir-debut", oeuvre: DUNGEON, ep: 1 },
  { genre: "saison-complete", oeuvre: BLUEBOX, n: 25, ep: 1 },
  ep(JJK2, 14, { langue: "vf" }),
  { genre: "saison-complete", oeuvre: SPY, n: 12, ep: 9 },
  { genre: "suite-debut", oeuvre: SLIME4, ep: 1 },
  ep(BOCCHI, 12),
  ep(CSM, 7, { n: 3 }),
];
export function essaiSuivant(now: number, i = Math.floor(Math.random() * ALERTES.length)): Notif {
  return { ...ALERTES[i % ALERTES.length], cle: `test:${now}`, creeLe: now, luLe: null, test: true };
}
/** L'image de l'alerte : la carte dessinee si elle existe, sinon la banniere. */
export const imageDe = (n: Notif, langue: "fr" | "en", origine: string) =>
  n.oeuvre?.id === FRIEREN.id && n.ep === ESSAI.ep ? origine + imageEssai(langue) : n.oeuvre?.banniere ?? null;

const H = 3_600_000;
/** Une cloche bien remplie : [il y a tant d'heures, modele, lue, enlevee]. */
export function remplissage(now: number): { n: Notif; retire: number | null }[] {
  const l: [number, Modele, 1?, 1?][] = [
    [0.05, ep(FRIEREN, 8)],
    [0.4, { genre: "suite-debut", oeuvre: SOLO2, avant: SOLO, ep: 1 }],
    [0.9, { genre: "ami-demande", ami: ami("Haru"), lien: "/en/profile/me#friends" }],
    [1.5, { genre: "avoir-debut", oeuvre: DUNGEON, ep: 1 }],
    [2.2, ep(OP, 1160)],
    [2.6, ep(OP, 1159)],
    [2.9, ep(OP, 1158)],
    [3.3, { genre: "saison-complete", oeuvre: BLUEBOX, n: 25, ep: 1 }],
    [4.1, { genre: "suite-annoncee", oeuvre: MASHLE }],
    [5.5, ep(LARMES, 1)],
    [26, ep(JJK2, 14)],
    [27, ep(JJK2, 13)],
    [28, ep(CSM, 12, { n: 3 })],
    [29, { genre: "saison-complete", oeuvre: SPY, n: 12, ep: 9 }],
    [30, { genre: "suite-annoncee", oeuvre: ALYA }],
    [31, { genre: "suite-debut", oeuvre: OSHI2, avant: OSHI, ep: 1 }, 1],
    [33, { genre: "ami-accepte", ami: ami("Lucie avec un pseudo vraiment très long"), lien: "/en/profile/me#friends" }, 1],
    [52, ep(KIMETSU, 26), 1],
    [54, ep(BOCCHI, 12), 1],
    [70, { genre: "avoir-debut", oeuvre: MUSHOKU2, ep: 1 }, 1],
    [75, ep(COLEUS, 3), 1],
    [80, { genre: "reprendre", oeuvre: STEINS, ep: 9 }, 1],
    [97, ep(KAGUYA, 13), 1],
    [99, { genre: "suite-existe", oeuvre: JJK2, avant: JJK, ep: 1 }, 1],
    [120, { genre: "suite-debut", oeuvre: SLIME4, ep: 1 }, 1],
    [150, ep(ABYSS, 13), 1],
    [170, ep(JOJO, 39), 1],
    [200, { genre: "saison-complete", oeuvre: VIOLET, n: 13, ep: 1 }, 1],
    [240, ep(HXH, 148), 1],
    [300, { genre: "reprendre", oeuvre: DEATH, ep: 24 }, 1],
    [400, ep(AOT, 25), 1],
    [20, ep(OP, 1157), 1, 1],
    [44, ep(FRIEREN, 7), 1, 1],
    [60, { genre: "avoir-debut", oeuvre: OSHI, ep: 1 }, 1, 1],
    [90, ep(SPY, 8), 1, 1],
    [110, { genre: "suite-debut", oeuvre: MUSHOKU2, ep: 1 }, 1, 1],
    [140, ep(DUNGEON, 24), 1, 1],
    [220, { genre: "saison-complete", oeuvre: SOLO, n: 12, ep: 1 }, 1, 1],
    [330, ep(BLUEBOX, 25), 1, 1],
    [500, { genre: "reprendre", oeuvre: AOT, ep: 12 }, 1, 1],
  ];
  return l.map(([h, x, lue, enlevee], i) => {
    const quand = Math.floor(now - h * H);
    return { n: { ...x, cle: `test:s${i}`, creeLe: quand, luLe: lue ? quand + H / 6 : null, test: true }, retire: enlevee ? quand + H / 4 : null };
  });
}
