import Head from "next/head";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { cranSous, etatTrailer, FOIS_DEFAUT, FOIS_MAX, FOIS_MIN, retiensFois } from "@/lib/player/trailerSobre";

const TrailerVidstack = dynamic(() => import("@/components/anime/v2/TrailerVidstack"), { ssr: false });

/**
 * JUSQU'OU CE TELEPHONE TIENT LA BANDE-ANNONCE AGRANDIE (24/12/2026, Luc). Le simulateur
 * d'Apple ne peut pas jouer YouTube : la seule mesure possible est ici, sur le vrai telephone.
 * Un repere pose avant chaque taille dit, au retour, ce qui a arrete la page. SEULE une page
 * tuee sans prevenir accuse la taille : rechargee ou quittee, elle envoie `pagehide` ; en
 * arriere-plan, le telephone la ferme pour d'autres raisons (la premiere version accusait
 * Safari dans tous les cas, meme dans Opera). Non indexee, sans lien public.
 */
const TAILLES = [5, 9, 16, 32, 64, 100, 200];
const JOUE_MS = 8000;
const PAUSE_MS = 900;
const TROU_MS = 1500;
const VIDEO = "6vMuWuWlW4I";
const EN_COURS = "as-lab-trailer2";

type Resultat = { fois: number; ok: boolean; note: string };
type Etat = { faits: Resultat[]; fois: number; sortie?: "partie" | "fond" };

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
const marque = (sortie?: Etat["sortie"]) => {
  const e = lis();
  if (e) range({ ...e, sortie });
};
const dors = (ms: number) => new Promise((r) => setTimeout(r, ms));

export default function LabTrailer() {
  const [faits, setFaits] = useState<Resultat[]>([]);
  const [fois, setFois] = useState<number | null>(null);
  const [passe, setPasse] = useState(0); // 0 : lecture libre
  const [service, setService] = useState<{ fois: number; tuee: boolean } | null>(null);
  const [note, setNote] = useState("");
  const [saisie, setSaisie] = useState("");
  const lecteur = useRef<any>(null);
  const tour = useRef(0);
  /* Le depart de la fiche, a l'identique : un timbre, puis la video entiere. */
  const [leger, setLeger] = useState(true);
  const [ouvert, setOuvert] = useState(false);
  useEffect(() => {
    setOuvert(!leger);
    if (fois == null || !leger) return;
    let vue = 0;
    const debut = performance.now();
    const t = window.setInterval(() => {
      if ((lecteur.current?.state?.currentTime ?? 0) > 0.5) vue ||= performance.now();
      if ((vue && performance.now() - vue > 4000) || performance.now() - debut > 9000) setOuvert(true);
    }, 200);
    return () => window.clearInterval(t);
  }, [fois, passe, leger]);

  useEffect(() => {
    const e = lis();
    range(null);
    if (e?.fois) {
      const recharge = (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)?.type === "reload";
      const tuee = !e.sortie;
      if (tuee) retiensFois(cranSous(e.fois));
      setFaits([
        ...e.faits,
        {
          fois: e.fois,
          ok: false,
          note: tuee ? "page tuée par le téléphone" : e.sortie === "fond" ? "page fermée en arrière-plan" : recharge ? "page rechargée" : "page quittée",
        },
      ]);
      if (!tuee) setNote("La taille n’y est pour rien : le réglage ne change pas.");
    }
    setService(etatTrailer());
    const part = () => marque("partie");
    const revient = () => marque(undefined);
    // En partant, le navigateur envoie `pagehide` PUIS « cachee » : le depart l'emporte.
    const vue = () => lis()?.sortie !== "partie" && marque(document.hidden ? "fond" : undefined);
    window.addEventListener("pagehide", part);
    window.addEventListener("pageshow", revient);
    document.addEventListener("visibilitychange", vue);
    return () => {
      tour.current++;
      range(null);
      window.removeEventListener("pagehide", part);
      window.removeEventListener("pageshow", revient);
      document.removeEventListener("visibilitychange", vue);
    };
  }, []);

  const arrete = () => {
    tour.current++;
    range(null);
    setFois(null);
    setPasse(0);
  };

  const libre = (n: number) => {
    arrete();
    setNote("");
    range({ faits: [], fois: n });
    setFois(n);
  };

  /** « 9 », « x9 » ou « 7,5 ». */
  const voulu = Number(saisie.replace(/[x×\s]/gi, "").replace(",", "."));
  const valable = saisie.trim() !== "" && voulu >= FOIS_MIN && voulu <= FOIS_MAX;

  const garde = (n: number | null) => {
    retiensFois(n);
    setService(etatTrailer());
  };

  const commence = async () => {
    arrete();
    setNote("");
    const moi = tour.current;
    const l: Resultat[] = [];
    setFaits(l);
    for (const n of TAILLES) {
      let souci = "";
      for (let k = 1; k <= 3 && !souci; k++) {
        range({ faits: [...l], fois: n });
        setPasse(k);
        setFois(n);
        let pire = 0;
        let der = performance.now();
        let tourne = true;
        let cachee = false;
        const image = (t: number) => {
          pire = Math.max(pire, t - der);
          der = t;
          cachee ||= document.hidden;
          if (tourne) requestAnimationFrame(image);
        };
        const cache = () => (cachee = true);
        document.addEventListener("visibilitychange", cache);
        requestAnimationFrame(image);
        await dors(JOUE_MS);
        tourne = false;
        document.removeEventListener("visibilitychange", cache);
        if (tour.current !== moi) return;
        const temps = lecteur.current?.state?.currentTime ?? 0;
        setFois(null);
        await dors(PAUSE_MS);
        if (tour.current !== moi) return;
        if (cachee) souci = "page passée en arrière-plan";
        else if (temps < 1.5) souci = "la vidéo n’a pas démarré";
        else if (pire > TROU_MS) souci = `page figée ${(pire / 1000).toFixed(1)} s`;
      }
      l.push({ fois: n, ok: !souci, note: souci || "tient" });
      setFaits([...l]);
      if (souci) break;
    }
    arrete();
    setNote("Essai fini. Choisis une taille plus haut pour la garder.");
  };

  const bouton = "min-h-[48px] w-full rounded-xl font-karla text-[15px] font-bold";
  return (
    <>
      <Head>
        <title>Essai de la bande-annonce</title>
        <meta name="robots" content="noindex" />
      </Head>
      <main className="mx-auto flex min-h-screen max-w-[640px] flex-col gap-4 px-4 pb-28 pt-[max(24px,env(safe-area-inset-top))] text-white">
        <h1 className="font-outfit text-2xl font-bold">Essai de la bande-annonce</h1>
        {service && (
          <p className="font-karla text-[15px] leading-relaxed text-white/70" data-service={service.fois}>
            En service sur ce téléphone : <b className="text-white">×{service.fois}</b>.
            {service.tuee && " Baissé tout seul : le téléphone a tué une page pendant une bande-annonce."}
          </p>
        )}
        <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-black">
          {fois != null && (
            <div className={`as-lab-nu absolute inset-0 ${ouvert ? "" : "as-trailer-fente"}`}>
              <TrailerVidstack key={`${fois}-${passe}`} ytId={VIDEO} title="" autoPlay muet fois={fois} onPlaying={() => {}} playerRef={lecteur} />
            </div>
          )}
          {fois != null && !ouvert && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`https://i.ytimg.com/vi/${VIDEO}/hqdefault.jpg`} alt="" className="absolute inset-0 h-full w-full object-cover" />
          )}
        </div>
        <p className="font-karla text-[15px] text-white/70">Appuie sur une taille : la vidéo joue tant que tu veux. Nos boutons sont cachés ici : ce qui reste au centre vient de YouTube, et rétrécit quand la taille monte.</p>
        <div className="grid grid-cols-4 gap-2">
          {TAILLES.map((n) => (
            <button key={n} type="button" onClick={() => libre(n)} className={`${bouton} ${fois === n && !passe ? "bg-action" : "bg-white/[0.07] ring-1 ring-white/10"}`}>
              ×{n}
            </button>
          ))}
          <button type="button" onClick={arrete} disabled={fois == null} className={`${bouton} bg-white/[0.07] ring-1 ring-white/10 disabled:opacity-40`}>
            Arrêter
          </button>
        </div>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            (document.activeElement as HTMLElement | null)?.blur?.();
            if (valable) libre(voulu);
          }}
        >
          <input
            value={saisie}
            onChange={(e) => setSaisie(e.target.value)}
            inputMode="decimal"
            enterKeyHint="go"
            autoComplete="off"
            aria-label="Autre taille"
            placeholder={`Autre taille, de ${FOIS_MIN} à ${FOIS_MAX}`}
            className="min-h-[48px] min-w-0 flex-1 rounded-xl bg-white/[0.07] px-4 font-karla text-[16px] text-white outline-none ring-1 ring-white/10 placeholder:text-white/40 focus:ring-white/40"
          />
          <button type="submit" disabled={!valable} className="min-h-[48px] shrink-0 rounded-xl bg-action px-5 font-karla text-[15px] font-bold disabled:opacity-40">
            {valable ? `Essayer ×${voulu}` : "Essayer"}
          </button>
        </form>
        <button type="button" role="switch" aria-checked={leger} disabled={passe > 0} onClick={() => (arrete(), setLeger((v) => !v))} className={`${bouton} flex items-center justify-between bg-white/[0.07] px-4 ring-1 ring-white/10`}>
          Départ allégé (comme sur la fiche)
          <span className={leger ? "text-emerald-400" : "text-white/50"}>{leger ? "Oui" : "Non"}</span>
        </button>
        {fois != null && !passe && (
          <button type="button" onClick={() => garde(fois)} className={`${bouton} bg-action`}>
            Garder ×{fois} sur ce téléphone
          </button>
        )}
        {service && (service.tuee || service.fois !== FOIS_DEFAUT) && (
          <button type="button" onClick={() => garde(null)} className={`${bouton} bg-white/[0.07] ring-1 ring-white/10`}>
            Revenir à ×{FOIS_DEFAUT}
          </button>
        )}
        <button type="button" disabled={passe > 0} onClick={() => void commence()} className={`${bouton} bg-white/[0.07] ring-1 ring-white/10 disabled:opacity-50`}>
          {passe ? `×${fois ?? ""}, essai ${passe} sur 3` : "Tout essayer à la suite (4 min)"}
        </button>
        {note && <p className="font-karla text-[15px] text-white/70">{note}</p>}
        <ul className="flex flex-col gap-2 font-karla text-[15px]">
          {faits.map((r) => (
            <li key={r.fois} className="flex justify-between rounded-xl bg-white/[0.05] px-4 py-3">
              <b>×{r.fois}</b>
              <span className={r.ok ? "text-emerald-400" : "text-red-400"}>{r.note}</span>
            </li>
          ))}
        </ul>
      </main>
    </>
  );
}
