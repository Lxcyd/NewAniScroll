import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import dynamic from "next/dynamic";
import { preloadPlayerCode } from "@/lib/watch/playerCode";
import { detectBars, peekBars, type TrailerBars } from "@/lib/preview/trailerBars";
import { useDataSaver } from "@/lib/prefs/dataSaver";
import { useAmbientLights } from "@/lib/prefs/ambientLights";


const TrailerVidstack = dynamic(() => import("./TrailerVidstack"), { ssr: false });
/* Le moteur de lumiere (WebGL) ne pese pas sur l'ouverture de la fiche. */
const TrailerGlow = dynamic(() => import("./TrailerGlow"), { ssr: false });

/** Plafond du rognage des bandes noires (meme regle que TrailerStage, MAX_ZOOM). */
const MAX_ZOOM = 1.6;

/**
 * La vignette en HD : `maxresdefault` (1280×720), puis `hq720`, puis l'adresse
 * rangee (souvent `hqdefault`, 480×360 avec bandes). Une vignette YouTube
 * absente repond par une image grise de 120×90 — c'est sa largeur qui la
 * trahit (meme cascade que MusicCard).
 */
function useHdThumb(ytId: string, thumb?: string | null) {
  const list = useMemo(() => {
    const base = `https://i.ytimg.com/vi/${ytId}`;
    return [`${base}/maxresdefault.jpg`, `${base}/hq720.jpg`, thumb || `${base}/hqdefault.jpg`];
  }, [ytId, thumb]);
  const [i, setI] = useState(0);
  useEffect(() => setI(0), [list]);
  const next = () => setI((k) => Math.min(k + 1, list.length - 1));
  return {
    src: list[i],
    onLoad: (e: React.SyntheticEvent<HTMLImageElement>) => {
      if (e.currentTarget.naturalWidth <= 120 && i < list.length - 1) next();
    },
    onError: () => {
      if (i < list.length - 1) next();
    },
  };
}

/**
 * La vignette de la bande-annonce, qui devient le lecteur sur place (11/12/2026,
 * Luc : « la video doit se lire directement dans la page », avec notre propre
 * interface — cf. TrailerVidstack).
 *
 * - Avant la lecture : l'image HD, le bouton, et le titre en haut a gauche
 *   (comme YouTube) sur un flou sans bord net (16/12/2026).
 * - En lecture : nos commandes Vidstack ; le titre revient avec elles.
 * - Autour : les lumieres d'ambiance (TrailerGlow), reglables dans le menu.
 *
 * Le lecteur se monte des que la main approche (survol, focus, doigt pose) :
 * l'iframe YouTube est prete au clic, qui lance alors le son tout de suite.
 */
export default function TrailerTile({
  ytId,
  thumb,
  title,
  style,
}: {
  ytId: string;
  thumb?: string | null;
  title: string;
  kind?: string;
  site?: string;
  style?: CSSProperties;
}) {
  const [arme, setArme] = useState(false);
  const [veut, setVeut] = useState(false);
  const [lance, setLance] = useState(false);
  const lecteur = useRef<any>(null);
  const hd = useHdThumb(ytId, thumb);

  /* Bandes noires incrustees dans la video : rognees par un agrandissement. */
  const [bars, setBars] = useState<TrailerBars>(() => peekBars(ytId));
  useEffect(() => {
    let vivant = true;
    void detectBars(ytId).then((b) => vivant && setBars(b));
    return () => {
      vivant = false;
    };
  }, [ytId]);
  const zoom = Math.min(MAX_ZOOM, Math.max(1, 1 / (1 - 2 * bars.tb), 1 / (1 - 2 * bars.lr)));

  /* Lumieres d'ambiance : pas sous Economie de donnees, pas au doigt.
     ELLES RESTENT CALEES EN PLEIN ECRAN (16/12/2026, Luc) : demontee a
     l'entree, la copie repartait de zero a la sortie et la lumiere changeait
     sous une video en pause. */
  const ambiance = useAmbientLights();
  const dataSaver = useDataSaver();
  const [touch, setTouch] = useState(false);
  useEffect(() => {
    setTouch(window.matchMedia("(hover: none) and (pointer: coarse)").matches);
  }, []);
  const halo = ambiance && !dataSaver && !touch;

  const armer = () => {
    if (arme) return;
    preloadPlayerCode();
    setArme(true);
  };
  const lire = () => {
    armer();
    setVeut(true);
    /* Lecteur deja pret (monte au survol) : on le lance nous-memes, dans le
       geste du clic. Sinon `autoplay` le lancera des qu'il sera pret. Si le
       navigateur refuse, on decouvre le lecteur : son bouton prend le relais. */
    const p = lecteur.current;
    if (p?.state?.canPlay) {
      Promise.resolve(p.play()).catch(() => setLance(true));
    } else if (veut) setLance(true);
  };
  const surLecture = (p: boolean) => {
    if (p) setLance(true);
  };

  return (
    /* Pas d'`isolation` ici : le halo (z-index -1) doit descendre jusqu'au
       contexte de la fiche (Overview) pour passer SOUS les blocs voisins. */
    <div style={{ position: "relative", width: "100%", ...style }}>
      {halo && (
        <TrailerGlow ytId={ytId} image={hd.src} live={lance} zoom={zoom} playerRef={lecteur} />
      )}
      <div style={S.cadre} onPointerEnter={armer} onFocus={armer} onTouchStart={armer}>
        {arme && (
          <div style={{ position: "absolute", inset: 0 }}>
            <TrailerVidstack
              ytId={ytId}
              title={title}
              poster={hd.src}
              autoPlay={veut}
              zoom={zoom}
              onPlaying={surLecture}
              playerRef={lecteur}
            />
          </div>
        )}

        {/* Avant la premiere lecture : la vignette entiere, cliquable. */}
        {!lance && (
          <button type="button" onClick={lire} aria-label={title} style={S.couverture}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={hd.src}
              onLoad={hd.onLoad}
              onError={hd.onError}
              alt=""
              loading="lazy"
              decoding="async"
              style={S.image}
            />
            <div style={S.voile}>
              <div style={S.play}>
                {/* Triangle aux coins arrondis (16/12/2026, Luc). */}
                <svg width="26" height="26" viewBox="0 0 24 24" fill="white" style={{ marginLeft: 3 }} aria-hidden="true">
                  <path d="M7 5.4v13.2a1.4 1.4 0 0 0 2.13 1.2l10.4-6.6a1.4 1.4 0 0 0 0-2.4L9.13 4.2A1.4 1.4 0 0 0 7 5.4z" />
                </svg>
              </div>
            </div>
            <div className="as-trailer-titre as-trailer-titre--on">
              <span>{title}</span>
            </div>
          </button>
        )}
      </div>
    </div>
  );
}

const S: Record<string, CSSProperties> = {
  cadre: {
    position: "relative",
    aspectRatio: "16/9",
    borderRadius: 12,
    overflow: "hidden",
    background: "#000",
    display: "block",
    width: "100%",
  },
  couverture: {
    position: "absolute",
    inset: 0,
    padding: 0,
    border: 0,
    background: "#000",
    cursor: "pointer",
    zIndex: 15,
    display: "block",
    width: "100%",
    textAlign: "left",
  },
  image: { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" },
  voile: {
    position: "absolute",
    inset: 0,
    display: "grid",
    placeItems: "center",
    background: "radial-gradient(circle at center, rgba(0,0,0,0.1), rgba(0,0,0,0.35))",
  },
  play: {
    width: 64,
    height: 64,
    borderRadius: 32,
    /* Plein, pas translucide (16/12/2026, Luc). */
    background: "var(--accent, #E94560)",
    display: "grid",
    placeItems: "center",
    boxShadow: "0 12px 30px color-mix(in srgb, var(--accent, #E94560) 40%, transparent)",
  },
};
