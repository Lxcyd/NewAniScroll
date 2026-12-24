import Head from "next/head";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import {
  dernierArret,
  FOIS_DEFAUT,
  FOIS_MAX,
  FOIS_MIN,
  HAUT_DEFAUT,
  reglageTrailer,
  retiensReglage,
  suisTrailer,
  zoomDessine,
  type Arret,
  type Etape,
  type Reglage,
} from "@/lib/player/trailerSobre";

const TrailerVidstack = dynamic(() => import("@/components/anime/v2/TrailerVidstack"), { ssr: false });

/**
 * JUSQU'OU CE TELEPHONE TIENT LA BANDE-ANNONCE AGRANDIE, ET CE QUI ARRETE LA PAGE (24/12/2026,
 * Luc). Le simulateur d'Apple ne peut pas jouer YouTube : la seule mesure possible est ici, sur
 * le vrai telephone. Meme journal que la fiche (lib/player/trailerSobre). Non indexee, sans lien
 * public.
 */
const TAILLES = [5, 9, 10, 12, 16, 24, 32, 100];
const HAUTEURS = [1, 1.5, 2, 3];
const VIDEO = "6vMuWuWlW4I";
const ID = "lab";
const COUVRE_MS = 4000;

const s1 = (ms: number) => (Math.max(0, ms) / 1000).toFixed(1).replace(".", ",") + " s";
const mode = (r: Reglage) => `×${r.fois}, hauteur ×${String(r.haut).replace(".", ",")}${r.zoom ? ", dessin direct" : ""}`;
const QUAND: Record<Etape, string> = {
  prepare: "après le début du chargement",
  lance: "après le lancement, notre image encore devant",
  affiche: "après l’affichage de la vidéo",
};
const phrase = (a: Arret) => {
  const duree = s1(a.t - a.depuis);
  switch (a.cause) {
    case "tuee":
      return `Page tuée par le téléphone, ${duree} ${QUAND[a.etape]}. Le navigateur l’a relancée tout seul.`;
    case "site":
      return `Page rechargée par le site : ${a.raison || "raison inconnue"}.`;
    case "fond":
      return "Page fermée pendant qu’elle était en arrière-plan. La taille n’y est pour rien.";
    case "rechargee":
      return "Page rechargée à la main ou par le navigateur, sans avoir été tuée. La taille n’y est pour rien.";
    default:
      return "Page quittée normalement. La taille n’y est pour rien.";
  }
};

export default function LabTrailer() {
  const [joue, setJoue] = useState<Reglage | null>(null);
  const [service, setService] = useState<(Reglage & { tuee: boolean }) | null>(null);
  const [arret, setArret] = useState<Arret | null>(null);
  const [direct, setDirect] = useState<boolean | null>(null);
  const [choix, setChoix] = useState<Reglage>({ fois: FOIS_DEFAUT, haut: HAUT_DEFAUT, zoom: false });
  const [saisie, setSaisie] = useState("");
  const [essai, setEssai] = useState(0);
  const [ouvert, setOuvert] = useState(false);
  const [duree, setDuree] = useState(0);
  const [partie, setPartie] = useState(true);
  const lecteur = useRef<any>(null);
  const ouvertRef = useRef(false);
  ouvertRef.current = ouvert;

  useEffect(() => {
    setArret(dernierArret());
    const r = reglageTrailer();
    setService(r);
    setChoix({ fois: r.fois, haut: r.haut, zoom: r.zoom });
    void zoomDessine().then(setDirect);
  }, []);

  /* Le depart de la fiche, a l'identique : notre image devant, un timbre dessous, puis la video. */
  useEffect(() => {
    setOuvert(false);
    setDuree(0);
    if (!joue) return;
    let vue = 0;
    let affichee = 0;
    const debut = performance.now();
    const t = window.setInterval(() => {
      const n = performance.now();
      if ((lecteur.current?.state?.currentTime ?? 0) > 0.5) vue ||= n;
      if ((vue && n - vue > COUVRE_MS) || n - debut > 9000) {
        affichee ||= n;
        setOuvert(true);
        setPartie(!!vue);
        setDuree(Math.floor((n - affichee) / 1000));
      }
    }, 200);
    const fin = suisTrailer(ID, joue, () => {
      const s = lecteur.current?.state;
      return { etape: ouvertRef.current ? "affiche" : s?.playing ? "lance" : "prepare", temps: s?.currentTime ?? 0, joue: !!s?.playing };
    });
    return () => {
      window.clearInterval(t);
      fin();
    };
  }, [joue]);

  const lance = (r: Reglage) => {
    setChoix(r);
    setEssai((n) => n + 1);
    setJoue({ ...r });
  };
  const change = (r: Reglage) => (joue ? lance(r) : setChoix(r));
  const garde = (r: Reglage | null) => {
    retiensReglage(r);
    setService(reglageTrailer());
  };

  /** « 9 », « x9 » ou « 7,5 ». */
  const voulu = Number(saisie.replace(/[x×\s]/gi, "").replace(",", "."));
  const valable = saisie.trim() !== "" && voulu >= FOIS_MIN && voulu <= FOIS_MAX;

  const base = "min-h-[48px] w-full rounded-xl font-karla text-[15px] font-bold";
  const gris = "bg-white/[0.07] ring-1 ring-white/10";
  return (
    <>
      <Head>
        <title>Essai de la bande-annonce</title>
        <meta name="robots" content="noindex" />
      </Head>
      <main className="mx-auto flex min-h-screen max-w-[640px] flex-col gap-4 px-4 pb-28 pt-[max(24px,env(safe-area-inset-top))] font-karla text-[15px] text-white">
        <h1 className="font-outfit text-2xl font-bold">Essai de la bande-annonce</h1>
        {arret && (
          <div className={`rounded-xl px-4 py-3 leading-relaxed ${gris}`} data-arret={arret.cause}>
            <b className="block">Dernier arrêt de la page{arret.id === ID ? "" : " (sur une fiche)"} : {mode(arret.reglage)}</b>
            <span className="text-white/75">{phrase(arret)}</span>
          </div>
        )}
        {service && (
          <p className="leading-relaxed text-white/70" data-service={service.fois}>
            En service sur les fiches : <b className="text-white">{mode(service)}</b>.
            {service.tuee && " Baissé tout seul après une page tuée."}
          </p>
        )}
        <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-black">
          {joue && (
            <div key={essai} className={`as-lab-nu absolute inset-0 ${ouvert ? "" : "as-trailer-fente"}`}>
              <TrailerVidstack ytId={VIDEO} title="" autoPlay muet fois={joue.fois} haut={joue.haut} dessineZoom={joue.zoom} onPlaying={() => {}} playerRef={lecteur} />
            </div>
          )}
          {joue && !ouvert && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`https://i.ytimg.com/vi/${VIDEO}/hqdefault.jpg`} alt="" className="absolute inset-0 h-full w-full object-cover" />
          )}
        </div>
        <p className="text-white/70" data-etat>
          {!joue ? "Appuie sur une taille : la vidéo joue tant que tu veux." : ouvert && !partie ? "YouTube n’a pas démarré. Appuie de nouveau sur la taille." : ouvert ? `${mode(joue)} : la vidéo tient depuis ${duree} s.` : "La vidéo se prépare derrière notre image."}
        </p>
        <h2 className="font-bold">Taille de l’iframe</h2>
        <div className="grid grid-cols-4 gap-2">
          {TAILLES.map((n) => (
            <button key={n} type="button" onClick={() => lance({ ...choix, fois: n })} className={`${base} ${choix.fois === n ? "bg-action" : gris}`}>
              ×{n}
            </button>
          ))}
        </div>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            (document.activeElement as HTMLElement | null)?.blur?.();
            if (valable) lance({ ...choix, fois: voulu });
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
            className={`min-h-[48px] min-w-0 flex-1 rounded-xl px-4 text-[16px] text-white outline-none placeholder:text-white/40 focus:ring-white/40 ${gris}`}
          />
          <button type="submit" disabled={!valable} className="min-h-[48px] shrink-0 rounded-xl bg-action px-5 font-bold disabled:opacity-40">
            {valable ? `Essayer ×${voulu}` : "Essayer"}
          </button>
        </form>
        <h2 className="font-bold">Hauteur de l’iframe</h2>
        <p className="-mt-2 leading-relaxed text-white/70">Plus basse, elle devrait peser moins. À ×1, le titre et le logo de YouTube apparaissent en tout petit.</p>
        <div className="grid grid-cols-4 gap-2">
          {HAUTEURS.map((h) => (
            <button key={h} type="button" data-haut={h} onClick={() => change({ ...choix, haut: h })} className={`${base} ${choix.haut === h ? "bg-action" : gris}`}>
              ×{String(h).replace(".", ",")}
            </button>
          ))}
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={choix.zoom}
          disabled={!direct}
          onClick={() => change({ ...choix, zoom: !choix.zoom })}
          className={`${base} flex items-center justify-between px-4 text-left ${gris}`}
        >
          Dessin direct
          <span className={choix.zoom ? "text-emerald-400" : "text-white/50"}>{direct === false ? "Pas sur cette version d’iOS" : choix.zoom ? "Oui" : "Non"}</span>
        </button>
        {joue && (
          <>
            <button type="button" onClick={() => garde(choix)} className={`${base} bg-action`}>
              Garder ce réglage sur les fiches
            </button>
            <button type="button" onClick={() => setJoue(null)} className={`${base} ${gris}`}>
              Arrêter
            </button>
          </>
        )}
        {service && (service.tuee || service.fois !== FOIS_DEFAUT || service.haut !== HAUT_DEFAUT || service.zoom) && (
          <button type="button" onClick={() => garde(null)} className={`${base} ${gris}`}>
            Revenir au réglage d’office
          </button>
        )}
      </main>
    </>
  );
}
