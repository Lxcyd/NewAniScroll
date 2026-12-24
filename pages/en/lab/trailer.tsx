import Head from "next/head";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { FOIS_DEFAUT, retiensFois } from "@/lib/player/trailerSobre";

const TrailerVidstack = dynamic(() => import("@/components/anime/v2/TrailerVidstack"), { ssr: false });

/**
 * JUSQU'OU CE TELEPHONE TIENT LA BANDE-ANNONCE AGRANDIE (24/12/2026, Luc : « ×200 »). Le
 * simulateur d'Apple ne peut pas jouer YouTube : la seule mesure possible est ici, sur le
 * vrai telephone. Chaque taille joue quelques secondes ; un repere pose avant dit, si Safari
 * ferme la page, laquelle etait de trop. La plus grande qui tient trois lancements de suite
 * est retenue pour toutes les bandes-annonces (lib/player/trailerSobre).
 * Non indexee, sans lien public.
 */
const TAILLES = [5, 8, 16, 32, 64, 100, 200];
const JOUE_MS = 8000;
const PAUSE_MS = 900;
const TROU_MS = 1500;
const VIDEO = "6vMuWuWlW4I";
const EN_COURS = "as-lab-trailer";

type Resultat = { fois: number; ok: boolean; note: string };
type Etat = { faits: Resultat[]; fois: number | null };

const lis = (): Etat | null => {
  try {
    return JSON.parse(localStorage.getItem(EN_COURS) || "null");
  } catch {
    return null;
  }
};
const range = (e: Etat | null) => {
  try {
    if (e) localStorage.setItem(EN_COURS, JSON.stringify(e));
    else localStorage.removeItem(EN_COURS);
  } catch {
    /* stockage refuse : une page fermee ne sera pas reconnue */
  }
};
const dors = (ms: number) => new Promise((r) => setTimeout(r, ms));

export default function LabTrailer() {
  const [faits, setFaits] = useState<Resultat[]>([]);
  const [fois, setFois] = useState<number | null>(null);
  const [passe, setPasse] = useState(0);
  const [retenu, setRetenu] = useState<number | null>(null);
  const lecteur = useRef<any>(null);
  const vivant = useRef(true);

  const conclut = (l: Resultat[]) => {
    const bon = l.filter((r) => r.ok).pop()?.fois ?? FOIS_DEFAUT;
    retiensFois(bon);
    setRetenu(bon);
    range(null);
  };

  /* Un repere encore la : la page s'est fermee pendant cette taille. */
  useEffect(() => {
    vivant.current = true;
    const e = lis();
    if (e?.fois) {
      const l = [...e.faits, { fois: e.fois, ok: false, note: "Safari a fermé la page" }];
      setFaits(l);
      conclut(l);
    }
    return () => {
      vivant.current = false;
    };
  }, []);

  const joue = async (n: number, k: number) => {
    setPasse(k);
    setFois(n);
    let pire = 0;
    let der = performance.now();
    let tourne = true;
    const image = (t: number) => {
      pire = Math.max(pire, t - der);
      der = t;
      if (tourne) requestAnimationFrame(image);
    };
    requestAnimationFrame(image);
    await dors(JOUE_MS);
    tourne = false;
    const temps = lecteur.current?.state?.currentTime ?? 0;
    setFois(null);
    await dors(PAUSE_MS);
    return { temps, pire };
  };

  const commence = async () => {
    setRetenu(null);
    const l: Resultat[] = [];
    setFaits(l);
    for (const n of TAILLES) {
      let note = "";
      for (let k = 1; k <= 3 && !note; k++) {
        range({ faits: [...l], fois: n });
        const { temps, pire } = await joue(n, k);
        if (!vivant.current) return range(null);
        if (temps < 1.5) note = "la vidéo n'a pas démarré";
        else if (pire > TROU_MS) note = `page figée ${(pire / 1000).toFixed(1)} s`;
      }
      l.push({ fois: n, ok: !note, note: note || "tient" });
      setFaits([...l]);
      if (note) break;
    }
    conclut(l);
  };

  const enCours = fois != null || (faits.length > 0 && retenu == null) || passe > 0;
  return (
    <>
      <Head>
        <title>Essai de la bande-annonce</title>
        <meta name="robots" content="noindex" />
      </Head>
      <main className="mx-auto flex min-h-screen max-w-[640px] flex-col gap-4 px-4 pb-10 pt-[max(24px,env(safe-area-inset-top))] text-white">
        <h1 className="font-outfit text-2xl font-bold">Essai de la bande-annonce</h1>
        <p className="font-karla text-[15px] leading-relaxed text-white/70">
          Chaque taille joue trois fois, en {TAILLES.length} étapes : environ 4 minutes. Garde la page ouverte. Si elle se recharge, c’est normal : la taille d’avant est retenue.
        </p>
        <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-black">
          {fois != null && (
            <TrailerVidstack key={`${fois}-${passe}`} ytId={VIDEO} title="" autoPlay muet fois={fois} onPlaying={() => {}} playerRef={lecteur} />
          )}
        </div>
        <button
          type="button"
          disabled={enCours && retenu == null}
          onClick={() => void commence()}
          className="min-h-[48px] w-full rounded-xl bg-action font-karla text-[15px] font-bold text-white disabled:opacity-50"
        >
          {fois != null ? `×${fois}, essai ${passe} sur 3` : enCours && retenu == null ? "Un instant" : retenu != null ? "Recommencer" : "Commencer"}
        </button>
        <ul className="flex flex-col gap-2 font-karla text-[15px]">
          {faits.map((r) => (
            <li key={r.fois} className="flex justify-between rounded-xl bg-white/[0.05] px-4 py-3">
              <b>×{r.fois}</b>
              <span className={r.ok ? "text-emerald-400" : "text-red-400"}>{r.note}</span>
            </li>
          ))}
        </ul>
        {retenu != null && (
          <>
            <p className="font-karla text-[15px] font-bold">Retenu : ×{retenu}, pour toutes les bandes-annonces de ce téléphone.</p>
            <button type="button" onClick={() => { retiensFois(null); setRetenu(FOIS_DEFAUT); }} className="min-h-[48px] w-full rounded-xl bg-white/[0.07] font-karla text-[15px] font-bold ring-1 ring-white/10">
              Revenir à ×{FOIS_DEFAUT}
            </button>
          </>
        )}
      </main>
    </>
  );
}
