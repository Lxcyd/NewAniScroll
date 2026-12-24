import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import dynamic from "next/dynamic";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { MdPause, MdPlayArrow, MdVolumeOff, MdVolumeUp } from "react-icons/md";
import { preloadPlayerCode } from "@/lib/watch/playerCode";
/* Import statique : le halo (la vignette floutee) est dans le HTML serveur et
   charge avec la vignette elle-meme, pas apres le JS (17/12/2026, Luc). */
import TrailerGlow from "./TrailerGlow";
import { detectBars, peekBars, type TrailerBars } from "@/lib/preview/trailerBars";
import { useDataSaver } from "@/lib/prefs/dataSaver";
import { useAmbientLights } from "@/lib/prefs/ambientLights";
import { useGel } from "@/lib/mobile/gel";
import { FOIS_DEFAUT, FOIS_INVISIBLE, HAUT_DEFAUT, reglageTrailer, reprise, repriseRendue, suisTrailer, type Reglage } from "@/lib/player/trailerSobre";


const TrailerVidstack = dynamic(() => import("./TrailerVidstack"), { ssr: false });


/** Plafond du rognage des bandes noires (meme regle que TrailerStage, MAX_ZOOM). */
const MAX_ZOOM = 1.6;

/**
 * LES COINS : UN MASQUE, PAS UN CLIP — la methode du 28/10/2026 (TrailerStage,
 * STAGE_MASK). L'iframe YouTube est une surface a part : `border-radius` comme
 * `clip-path` la decoupent avec leur propre lissage, et au pixel du coin le noir
 * du fond passait dessous (pixels noirs signales par Luc le 17/12). Un masque
 * s'applique une seule fois, a l'image finale de tout le cadre. SVG sans taille
 * propre : il prend celle du cadre, le rayon reste de 12 px.
 */
const COINS_MASK = `url("data:image/svg+xml,${encodeURIComponent(
  "<svg xmlns='http://www.w3.org/2000/svg'><rect width='100%' height='100%' rx='12'/></svg>",
)}")`;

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
 * Le lecteur se monte des que la main approche (survol, focus ; au doigt, a l'appui) :
 * l'iframe YouTube est prete au clic, qui lance alors le son tout de suite.
 */
export default function TrailerTile({
  ytId,
  thumb,
  title,
  style,
  simple = false,
  auto = false,
  lumiere = null,
}: {
  ytId: string;
  thumb?: string | null;
  title: string;
  kind?: string;
  site?: string;
  style?: CSSProperties;
  /** Dans un panneau : ni lumieres autour, ni lecteur prepare d'avance. */
  simple?: boolean;
  /** Part toute seule, sans le son, avec les deux boutons de la carte du PC. */
  auto?: boolean;
  /** Ou poser les lumieres quand le cadre les couperait (panneau du bas). */
  lumiere?: HTMLElement | null;
}) {
  const { t } = useTranslation();
  const [arme, setArme] = useState(false);
  const [veut, setVeut] = useState(false);
  /** La video joue a l'ecran : la vignette s'efface (fondu), le halo suit. */
  const [lance, setLance] = useState(false);
  /** La vignette est partie (fin du fondu) : on la demonte. */
  const [couvertureOff, setCouvertureOff] = useState(false);
  const lecteur = useRef<any>(null);
  const cadreRef = useRef<HTMLDivElement>(null);
  /** Position au clic : la video « joue » quand son horloge la depasse. */
  const baseRef = useRef<number | null>(null);
  /** Demarrage a blanc au survol : non | en cours | pret. */
  const chaudRef = useRef<"non" | "en cours" | "pret">("non");
  /**
   * La copie des lumieres (une 2e iframe YouTube) attend que le lecteur soit
   * pret (17/12/2026, Luc : « met bcp de temps a se jouer au clic ») : montees
   * ensemble, avec la video de fond de la fiche, trois lecteurs YouTube se
   * disputaient le demarrage (1,8 s avant de pouvoir jouer, mesure sur dev).
   */
  const [copieOk, setCopieOk] = useState(false);
  /**
   * Clic arrive avant que le lecteur soit pret (~2 s apres l'ouverture, YouTube
   * ne fait pas plus vite) : une roue, mais seulement si l'attente depasse
   * ROUE_APRES_MS — un lancement prechauffe (0,3 s) n'en montre jamais (a 250 ms
   * elle clignotait juste avant l'image)
   * (17/12/2026, Luc : « met un icone de chargement »).
   */
  const [roue, setRoue] = useState(false);
  /** Clic pendant le demarrage a blanc : attend sa 1re image, puis pause, puis son. */
  const relanceRef = useRef<null | "attend" | "pause">(null);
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

  /* Lumieres d'ambiance : pas sous Economie de donnees.
     ELLES RESTENT CALEES EN PLEIN ECRAN (16/12/2026, Luc) : demontee a
     l'entree, la copie repartait de zero a la sortie et la lumiere changeait
     sous une video en pause. */
  const ambiance = useAmbientLights();
  const dataSaver = useDataSaver();
  /* `null` tant qu'on ne sait pas (22/12/2026). Parti de `false`, l'effet de
     prechargement ci-dessous passait AVANT la reponse, dans le meme rendu : le
     lecteur YouTube se montait sur chaque fiche au telephone, et Safari iOS
     fermait la page en arrivant dessus. */
  const [touch, setTouch] = useState<boolean | null>(null);
  useEffect(() => {
    setTouch(window.matchMedia("(hover: none) and (pointer: coarse)").matches);
  }, []);
  /* Au doigt, la vignette (~120 Ko) attend qu'on approche : le chargement
     differe du navigateur la prenait 1 250 px a l'avance, donc avant l'image
     principale de la fiche (23/12/2026). */
  const vignette = useRef<HTMLImageElement>(null);
  const [proche, setProche] = useState(false);
  useEffect(() => {
    const el = vignette.current;
    if (!touch || proche || !el) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setProche(true), { rootMargin: "350px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [touch, proche]);
  /*
   * AU DOIGT : LE LECTEUR SE PREPARE A L'APPROCHE, SANS RIEN JOUER, ET LE DOIGT NE
   * LE TOUCHE JAMAIS (24/12/2026, Luc : « on voit toujours le bouton pause de
   * YouTube »). C'est le doigt pose dans l'iframe qui faisait sortir les commandes
   * de YouTube. L'appui reste donc sur notre vignette, la video part muette (le seul
   * depart que Safari accepte a coup sur), et le son est demande dans le meme appui.
   * Refuse, Safari met en pause : on repart muet avec « Activer le son », qui le
   * redemande de la meme facon. Refuse encore, il lui faut un doigt DANS l'iframe
   * (`direct`) : elle reprend alors sa taille normale, la seule ou YouTube accepte
   * l'appui, mais SOUS notre vignette, jusqu'a ce que son bouton soit parti. Montree
   * a cette taille, elle affichait un bouton pause geant (24/12/2026, Luc).
   * Un seul lecteur, retire quand on s'eloigne : plusieurs iframes YouTube
   * faisaient fermer la page par Safari.
   */
  const [direct, setDirect] = useState(false);
  const [sonCoupe, setSonCoupe] = useState(false);
  /** L'iframe a pris le doigt : la vignette reste le temps que YouTube range ses boutons. */
  const [cache, setCache] = useState(false);
  /** Le son a ete demande depuis « Activer le son ». */
  const insiste = useRef(false);
  const joue = useRef(false);
  /*
   * LE DEPART CACHE (24/12/2026). YouTube montre son voile et son bouton ~4 s a chaque
   * depart, reprise ou saut, mais RIEN quand on rend seulement le son a une video qui
   * tourne deja (mesure avec le vrai lecteur, meme sans agrandir l'iframe). Pret, le
   * lecteur part donc muet sous la vignette, au ralenti pour ne pas manger le debut :
   * l'appui remet la vitesse et le son. Refuse (economie d'energie) : depart ordinaire.
   */
  const tourne = useRef<"non" | "demande" | "oui" | "fini">("non");
  const tours = useRef(0);
  /** L'appui a eu lieu : la video est pour le visiteur, plus un depart cache. */
  const voulu = useRef(false);
  const arreteDepart = () => {
    tourne.current = "non";
    tours.current = 0;
    voulu.current = false;
  };
  /** Quand le son a ete demande sans geste dans l'iframe : une pause juste apres
      est un refus de Safari. 0 : rien en attente. */
  const sonDemande = useRef(0);
  const demandeSon = () => {
    const p = lecteur.current;
    if (!p || (muetVoulu() && !insiste.current)) return;
    if (sonRefuse() && !insiste.current) return refuseSon();
    sonDemande.current = Date.now();
    couper(p, false);
    window.setTimeout(() => {
      if (sonDemande.current && lecteur.current?.state?.paused) refuseSon();
      else if (sonDemande.current) setSonCoupe(false);
      sonDemande.current = 0;
      insiste.current = false;
    }, 1400);
  };
  const refuseSon = () => {
    const p = lecteur.current;
    sonDemande.current = 0;
    retiensRefus();
    if (!p) return;
    couper(p, true);
    if (p.state.paused) Promise.resolve(p.play()).catch(() => setLance(true));
    setSonCoupe(true);
    if (insiste.current) setDirect(true);
    insiste.current = false;
  };
  const activeSon = () => {
    insiste.current = true;
    demandeSon();
  };
  const [reglage, setReglage] = useState<Reglage>({ fois: FOIS_DEFAUT, haut: HAUT_DEFAUT, zoom: false });
  const { fois } = reglage;
  /** La page a ete tuee en pleine bande-annonce : ou elle en etait, a rendre a l'appui. */
  const reprend = useRef(0);
  /** Depuis quand la video tourne sans s'arreter (0 : arretee). */
  const depuis = useRef(0);
  /** Une tache floue au centre, sur le bouton que YouTube montre ~4 s a chaque reprise
      et a chaque saut : a ×5 il fait encore 14 px. */
  const [tache, setTache] = useState(false);
  const tacheT = useRef(0);
  const couvre = () => {
    window.clearTimeout(tacheT.current);
    setTache(true);
    tacheT.current = window.setTimeout(() => setTache(false), TACHE_MS);
  };
  useEffect(() => () => window.clearTimeout(tacheT.current), []);
  useEffect(() => {
    if (!touch) return;
    setReglage(reglageTrailer());
    const r = reprise(ytId);
    if (!r) return;
    reprend.current = r.temps;
    const t = window.setTimeout(() => {
      if (window.scrollY < 40 && r.y > 200) window.scrollTo({ top: r.y, behavior: "instant" as ScrollBehavior });
    }, 700);
    return () => window.clearTimeout(t);
  }, [touch, ytId]);
  /* Le journal, tant que l'iframe est montee (lib/player/trailerSobre). */
  const etape = useRef<"prepare" | "lance" | "affiche">("prepare");
  etape.current = lance ? "affiche" : veut ? "lance" : "prepare";
  useEffect(() => {
    if (!touch || !arme) return;
    return suisTrailer(ytId, reglage, () => {
      const s = lecteur.current?.state;
      return { etape: etape.current, temps: s?.currentTime ?? 0, joue: !!s?.playing && etape.current !== "prepare" };
    });
  }, [touch, arme, ytId, reglage]);
  useEffect(() => {
    const el = cadreRef.current;
    if (!touch || dataSaver || simple || !el) return;
    let t = 0;
    let pres = false;
    /* L'iframe agrandie est ce que la page a de plus lourd : elle ne vient que la
       bande-annonce A L'ECRAN et la page immobile (24/12/2026 ; elle venait 500 px
       avant, donc en traversant la fiche, et Safari fermait la page). Jamais non plus de demontage en plein chargement : le lecteur
       YouTube y cherchait son iframe disparue. */
    const juge = () => {
      window.clearTimeout(t);
      if (pres) {
        if (window.scrollY > 0)
          t = window.setTimeout(() => {
            preloadPlayerCode();
            setArme(true);
          }, POSE_MS);
      } else
        t = window.setTimeout(() => {
          const p = lecteur.current;
          if (!p?.state) return;
          if (!p.state.canPlay) return juge();
          if (!p.state.paused && voulu.current) return;
          joue.current = false;
          arreteDepart();
          setArme(false);
          setDirect(false);
          setVeut(false);
          setLance(false);
          setCouvertureOff(false);
          setRoue(false);
          setSonCoupe(false);
          setCache(false);
        }, 1500);
    };
    const bouge = () => {
      if (pres) juge(); // chaque pas repousse la pose
    };
    const io = new IntersectionObserver(
      ([e]) => {
        pres = e.isIntersecting;
        juge();
      },
      { threshold: 0.35 },
    );
    io.observe(el);
    window.addEventListener("scroll", bouge, { passive: true });
    return () => {
      window.clearTimeout(t);
      io.disconnect();
      window.removeEventListener("scroll", bouge);
    };
  }, [touch, dataSaver, simple]);
  /* « Activer le son » : l'appui tombe dans l'iframe, on ne le voit pas, mais elle
     prend le focus. Elle a eu son geste, le son lui est permis. */
  useEffect(() => {
    if (!direct || !sonCoupe) return;
    const pris = () => {
      const p = lecteur.current;
      if (!p || !cadreRef.current?.contains(document.activeElement)) return;
      /* L'appui a aussi reveille les commandes de YouTube, ~4 s : la vignette les
         couvre, on entend deja la video. */
      setCache(true);
      window.setTimeout(() => setCache(false), 4600);
      couper(p, false);
      setSonCoupe(false);
      setDirect(false);
      window.setTimeout(() => {
        (document.activeElement as HTMLElement | null)?.blur?.();
        if (p.state.paused) Promise.resolve(p.play()).catch(() => {});
      }, 250);
    };
    window.addEventListener("blur", pris);
    return () => window.removeEventListener("blur", pris);
  }, [direct, sonCoupe]);
  /* Il arrive que YouTube ne reponde jamais a un lecteur (1 fois sur 6 au banc) :
     on le remonte, deux fois au plus. */
  const [essai, setEssai] = useState(0);
  useEffect(() => {
    if (!touch || !arme || essai > 1) return;
    const t = window.setTimeout(() => {
      if (lecteur.current?.state && !lecteur.current.state.canPlay) setEssai((n) => n + 1);
    }, 7000);
    return () => window.clearTimeout(t);
  }, [touch, arme, essai]);
  /* Eteindre le reglage ne demonte plus une copie deja chargee : elle attend en
     pause, cachee, et revient a la bonne image (cf. `allume`, TrailerGlow). */
  const [copieGardee, setCopieGardee] = useState(false);
  useEffect(() => {
    if (ambiance && copieOk) setCopieGardee(true);
  }, [ambiance, copieOk]);
  const halo = (ambiance || (copieGardee && !touch)) && !dataSaver && (!simple || (auto && !!lumiere)) && (!touch || proche || auto);

  /* La fiche passe sous une autre page : sa bande-annonce s'arrete et se demonte. */
  const gel = useGel();
  useEffect(() => {
    if (!gel) return;
    setArme(false);
    setVeut(false);
    setLance(false);
    setCouvertureOff(false);
    setDirect(false);
    setCache(false);
    setSonCoupe(false);
    joue.current = false;
    arreteDepart();
  }, [gel]);

  /* L'apercu : la video part toute seule, muette (le seul depart que Safari accepte
     sans geste). Sous Economie de donnees, il faut appuyer. */
  useEffect(() => {
    if (!auto || dataSaver || touch === null) return;
    preloadPlayerCode();
    voulu.current = true;
    setArme(true);
    setVeut(true);
  }, [auto, dataSaver, touch]);
  /* Ses deux boutons, ceux de la carte du PC (TrailerStage). */
  const [boutons, setBoutons] = useState(false);
  const [etat, setEtat] = useState({ pause: false, muet: true });
  useEffect(() => {
    if (!auto || !lance) return;
    return lecteur.current?.subscribe?.(({ paused, muted }: any) =>
      setEtat((e) => (e.pause === paused && e.muet === muted ? e : { pause: paused, muet: muted })),
    );
  }, [auto, lance, essai]);
  useEffect(() => {
    if (!boutons || etat.pause) return;
    const t = window.setTimeout(() => setBoutons(false), 2500);
    return () => window.clearTimeout(t);
  }, [boutons, etat.pause]);

  const armer = () => {
    if (arme) return;
    preloadPlayerCode();
    setArme(true);
  };

  /*
   * PRECHARGE DES L'OUVERTURE DE LA FICHE (17/12/2026, Luc), plus seulement au
   * survol : le lecteur se monte et demarre a blanc (cf. plus bas) sans attendre
   * la souris, et le clic est instantane meme sans survol prealable.
   *
   * Ce que ca coute : RIEN a nos quotas (tout vient de YouTube, aucun appel
   * Vercel ni Turso) ; au visiteur, le script du lecteur YouTube et le debut de
   * la video, quelques Mo. Une borne :
   *  - jamais au doigt ni sous Economie de donnees.
   * Sans attendre le repos : il en coutait jusqu'a 2 s, puis 0,3 s, et un clic
   * rapide tombait avant la fin du prechargement.
   * Plus d'attente que la bande-annonce approche de l'ecran (17/12/2026, Luc :
   * « encore tres lent au clic ») : le lecteur met ~2 s a etre pret, et qui
   * descendait droit a la video cliquait avant (mesure dans la fiche en pop-up :
   * 0,7 a 2,4 s d'attente). Il part donc a l'ouverture de la fiche, ou qu'elle
   * soit dans la page.
   */
  useEffect(() => {
    if (arme || touch !== false || dataSaver) return;
    /* Les connexions YouTube d'abord : ~0,1-0,3 s de gagnes sur le lecteur. */
    for (const href of ["https://www.youtube-nocookie.com", "https://www.youtube.com", "https://i.ytimg.com"]) {
      if (document.head.querySelector(`link[rel="preconnect"][href="${href}"]`)) continue;
      const l = document.createElement("link");
      l.rel = "preconnect";
      l.href = href;
      document.head.appendChild(l);
    }
    /* Tout de suite, plus au repos (17/12/2026) : apres un rechargement le
       lecteur n'est pret que ~2,1 s plus tard, chaque dixieme compte. */
    preloadPlayerCode();
    setArme(true);
  }, [arme, touch, dataSaver]);

  /*
   * LANCEMENT INSTANTANE (17/12/2026, Luc : « une demi-seconde noire »).
   *
   * Deux causes. La vignette partait des que YouTube annoncait « lecture »,
   * avant la premiere image : on voyait le noir du lecteur. Elle reste donc
   * jusqu'a la PREUVE que des images passent (l'horloge avance, meme regle que
   * l'apercu au survol, TrailerStage), puis s'efface en fondu.
   * Et YouTube met ~0,5-0,8 s a sortir sa premiere image d'une video jamais
   * lancee. Au survol, le lecteur demarre donc a blanc, MUET et cache sous la
   * vignette, puis se met en pause des la premiere image : au clic la video
   * est deja chargee et repart aussitot, avec le son. Pas au doigt ni sous
   * Economie de donnees (aucun flux pour rien).
   */
  useEffect(() => {
    if (!arme) return;
    let stop: (() => void) | null = null;
    tourne.current = "non"; // lecteur neuf
    const attendre = setInterval(() => {
      const p = lecteur.current;
      if (!p?.subscribe) return;
      clearInterval(attendre);
      stop = p.subscribe(({ canPlay, playing, paused, seeking, currentTime }: any) => {
        if (touch) {
          if (canPlay && !voulu.current && tourne.current === "non") {
            tourne.current = "demande";
            couper(p, true);
            Promise.resolve(p.play()).catch(() => {
              if (tourne.current === "demande") tourne.current = "fini";
            });
            return;
          }
          if (sonDemande.current && joue.current && paused) return refuseSon();
          if (seeking || (playing && !depuis.current)) couvre();
          if (!playing) return void (depuis.current = 0);
          depuis.current ||= performance.now();
          if (!voulu.current) {
            if (tourne.current === "demande") {
              tourne.current = "oui";
              p.provider?.setPlaybackRate?.(RALENTI);
            } else if (currentTime > DEPART_MAX_S && !seeking && tourne.current === "oui") {
              /* Personne n'appuie : retour au debut, puis arret (data, batterie). */
              if (++tours.current >= DEPART_TOURS) {
                tourne.current = "fini";
                p.pause();
              }
              p.provider?.setCurrentTime?.(0);
            }
            return;
          }
          if (currentTime > 0.04 && !joue.current) {
            joue.current = true;
            // Au fournisseur : Vidstack ignore un saut demande si tot.
            const saute = reprend.current > 6;
            if (saute) p.provider?.setCurrentTime?.(reprend.current - 1);
            reprend.current = 0;
            repriseRendue(ytId);
            if (!sonDemande.current && !auto) demandeSon();
            if (saute) return; // l'image d'apres sera la bonne
          }
          /* TOUT DE SUITE (24/12/2026, Luc : « je veux qu'on voie la video en direct ») : des
             que l'horloge avance, une vraie image passe. La vignette restait 4 s devant, le temps
             que YouTube range son habillage : on le laisse voir, minuscule. */
          if (currentTime > 0.04 && !seeking) setLance(true);
          return;
        }
        if (canPlay && chaudRef.current === "non" && baseRef.current === null && !dataSaver && !touch) {
          chaudRef.current = "en cours";
          p.muted = true;
          Promise.resolve(p.play()).catch(() => {
            chaudRef.current = "pret";
            setCopieOk(true);
            /* Demarrage muet refuse : la relance avec le son se fait directement. */
            if (relanceRef.current === "attend") {
              relanceRef.current = null;
              baseRef.current = p.state.currentTime || 0;
              p.muted = muetVoulu();
              Promise.resolve(p.play()).catch(() => setLance(true));
            }
          });
        }
        if (chaudRef.current === "en cours" && baseRef.current === null && playing && currentTime > 0) {
          chaudRef.current = "pret";
          p.pause();
          setCopieOk(true);
          if (relanceRef.current === "attend") relanceRef.current = "pause";
        }
        /* Clic arrive pendant le demarrage a blanc : la premiere image est la,
           la video s'est arretee dessus, on la relance AVEC le son — la meme
           sequence que le clic sur un lecteur deja prechauffe. */
        if (relanceRef.current === "pause" && paused && !playing) {
          relanceRef.current = null;
          baseRef.current = currentTime || 0;
          p.muted = muetVoulu();
          Promise.resolve(p.play()).catch(() => setLance(true));
        }
        if (baseRef.current !== null && playing && currentTime > baseRef.current + 0.04) setLance(true);
      });
    }, 50);
    return () => {
      clearInterval(attendre);
      stop?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arme, essai]);

  /* Le fondu de la vignette fini, on la demonte (duree = .as-trailer-cover). */
  useEffect(() => {
    if (!lance) return;
    const t = setTimeout(() => setCouvertureOff(true), 520);
    return () => clearTimeout(t);
  }, [lance]);

  const lire = () => {
    if (touch) {
      setTimeout(() => setRoue(true), ROUE_APRES_MS);
      const p = lecteur.current;
      voulu.current = true;
      p?.provider?.setPlaybackRate?.(1);
      if (tourne.current === "oui" && p?.state?.playing) {
        /* Elle tourne deja sous la vignette : on la montre et on rend le son, rien d'autre. */
        joue.current = true;
        if (reprend.current > 6) p.provider?.setCurrentTime?.(reprend.current - 1);
        reprend.current = 0;
        repriseRendue(ytId);
        setLance(true);
        demandeSon();
      } else if (p?.state?.canPlay) {
        couper(p, true);
        Promise.resolve(p.play()).catch(() => setLance(true));
        if (!sonRefuse()) demandeSon();
      } else {
        armer(); // `autoplay` muet le lancera
      }
      setVeut(true);
      setTimeout(() => setLance(true), 9000);
      return;
    }
    armer();
    setCopieOk(true);
    const deja = veut;
    setVeut(true);
    setTimeout(() => setRoue(true), ROUE_APRES_MS);
    const p = lecteur.current;
    if (!touch && !dataSaver && chaudRef.current !== "pret" && !deja) {
      /*
       * Lecteur pas encore prechauffe (17/12/2026, mesures apres rechargement) :
       * - lui rendre le son pendant qu'il demarre muet le fait mettre en pause
       *   par le navigateur (1,5 s avant l'image) ;
       * - pause puis lecture d'un coup pendant qu'il charge : YouTube ne
       *   repart plus du tout.
       * On laisse donc le demarrage a blanc aller a sa premiere image, puis
       * la relance avec le son se fait dans `subscribe` (cf. relanceRef).
       */
      relanceRef.current = "attend";
    } else if (p?.state?.canPlay) {
      /* Dans le geste du clic : le son est permis. */
      baseRef.current = p.state.currentTime || 0;
      p.muted = muetVoulu();
      Promise.resolve(p.play()).catch(() => setLance(true));
    } else if (deja) {
      /* Deuxieme clic et toujours rien : le bouton du lecteur prend le relais. */
      setLance(true);
    } else {
      /* Pas encore pret : `autoplay` le lancera. */
      baseRef.current = 0;
    }
    /* Filet : si aucune image ne vient (lecture refusee), on decouvre le
       lecteur et son bouton. */
    setTimeout(() => setLance(true), 4000);
  };

  return (
    /* Pas d'`isolation` ici : le halo (z-index -1) doit descendre jusqu'au
       contexte de la fiche (Overview) pour passer SOUS les blocs voisins. */
    <div style={{ position: "relative", width: "100%", ...style }}>
      {halo && poseLumiere(
        <TrailerGlow ytId={ytId} image={hd.src} live={!touch && arme && copieOk} montrer={lance} allume={ambiance} zoom={zoom} playerRef={lecteur} />,
        lumiere,
      )}
      <div
        ref={cadreRef}
        className="as-trailer-cadre"
        style={S.cadre}
        /* Au doigt, seul un vrai appui monte le lecteur (`lire`) : un doigt pose
           ici, c'est le plus souvent un defilement. */
        onPointerEnter={(e) => e.pointerType !== "touch" && armer()}
        onFocus={() => touch === false && armer()}
      >
        {arme && (
          <div style={{ position: "absolute", inset: 0 }} className={touch && !lance ? "as-trailer-fente" : undefined}>
            <TrailerVidstack
              key={essai}
              ytId={ytId}
              title={title}
              poster={hd.src}
              autoPlay={veut && (!!touch || dataSaver)}
              muet={!!touch} /* nee muette : sinon Vidstack rend le son avant le depart cache */
              direct={direct && lance}
              fois={touch ? fois : undefined}
              haut={touch ? reglage.haut : undefined}
              dessineZoom={!!touch && reglage.zoom}
              onAutoPlayFail={() => setLance(true)}
              zoom={zoom}
              onPlaying={() => {}}
              playerRef={lecteur}
            />
          </div>
        )}

        {/* Avant la premiere lecture : la vignette entiere, cliquable. */}
        {!couvertureOff && (
          <button
            type="button"
            onClick={lire}
            aria-label={title}
            className={`as-trailer-cover${lance ? " as-trailer-cover-off" : ""}`}
            style={S.couverture}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              ref={vignette}
              src={touch === false || proche || auto ? hd.src : undefined}
              onLoad={hd.onLoad}
              onError={hd.onError}
              alt=""
              loading="lazy"
              decoding="async"
              style={S.image}
            />
            {/* Au clic le bouton disparait d'un coup ; la roue ne vient que si
                le lecteur n'etait pas encore pret (cf. `roue`). */}
            <div style={S.centre}>
              {veut && roue && !lance && (
                <svg className="animate-spin" width="56" height="56" viewBox="0 0 50 50" aria-hidden="true">
                  <circle cx="25" cy="25" r="20" fill="none" stroke="rgba(255,255,255,0.25)" strokeWidth="4" />
                  <circle
                    cx="25"
                    cy="25"
                    r="20"
                    fill="none"
                    stroke="white"
                    strokeWidth="4"
                    strokeLinecap="round"
                    strokeDasharray="40 126"
                  />
                </svg>
              )}
              {!veut && (
                <div className="as-trailer-play" style={S.play}>
                  {/* Triangle aux coins arrondis (16/12/2026, Luc). Sans
                      decalage ajoute : sa boite est deja ~1,6 px a droite du
                      centre, la correction optique d'un triangle. */}
                  <svg width="26" height="26" viewBox="0 0 24 24" fill="white" aria-hidden="true">
                    <path d="M7 5.4v13.2a1.4 1.4 0 0 0 2.13 1.2l10.4-6.6a1.4 1.4 0 0 0 0-2.4L9.13 4.2A1.4 1.4 0 0 0 7 5.4z" />
                  </svg>
                </div>
              )}
            </div>
            <div className="as-trailer-titre as-trailer-titre--on">
              <span>{title}</span>
            </div>
          </button>
        )}
        {touch && lance && fois < FOIS_INVISIBLE && <div className="as-trailer-tache" data-on={tache || undefined} aria-hidden />}
        {/* L'iframe a sa taille normale : jamais a decouvert. */}
        {lance && (direct || cache) && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={hd.src} alt="" className="as-trailer-ecran" />
        )}
        {sonCoupe && lance && !auto && (
          <button type="button" className="as-trailer-son" data-direct={direct || undefined} onClick={activeSon}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 7.97v8.05A4.5 4.5 0 0 0 16.5 12zM14 3.23v2.06a7 7 0 0 1 0 13.42v2.06a9 9 0 0 0 0-17.54z" />
            </svg>
            {t(direct ? "anime.trailerSoundAgain" : "anime.trailerSound")}
          </button>
        )}
        {auto && lance && !direct && (
          <div className="as-apercu-touches" data-on={boutons || etat.pause || undefined} onClick={() => setBoutons((v) => !v)}>
            <button
              type="button"
              className="as-preview-videobtn"
              aria-label={t(etat.pause ? "player.play" : "player.pause")}
              onClick={(e) => {
                e.stopPropagation();
                const p = lecteur.current;
                if (!p) return;
                Promise.resolve(p.state.paused ? p.play() : p.pause()).catch(() => {});
                setBoutons(true);
              }}
            >
              {etat.pause ? <MdPlayArrow size={34} /> : <MdPause size={34} />}
            </button>
            <button
              type="button"
              className="as-preview-videobtn"
              aria-label={t(etat.muet ? "player.unmute" : "player.mute")}
              onClick={(e) => {
                e.stopPropagation();
                if (etat.muet) activeSon();
                else if (lecteur.current) couper(lecteur.current, true);
              }}
            >
              {etat.muet ? <MdVolumeOff size={24} /> : <MdVolumeUp size={24} />}
            </button>
          </div>
        )}
        {auto && lance && direct && (
          <span className="as-trailer-son" data-direct="" role="note">{t("anime.trailerSoundAgain")}</span>
        )}
      </div>
    </div>
  );
}

const poseLumiere = (halo: JSX.Element, hote: HTMLElement | null) => (hote ? createPortal(halo, hote) : halo);

const ROUE_APRES_MS = 400;
const TACHE_MS = 4600;
const POSE_MS = 450;
/** Le depart cache : la vitesse la plus lente de YouTube, jusqu'ou il va, combien de fois. */
const RALENTI = 0.25;
const DEPART_MAX_S = 5;
const DEPART_TOURS = 3;

/** Tout de suite, dans l'appui. `p.muted = x` ne fait que noter une preference que
    Vidstack applique plus tard : « muet » puis « avec le son » s'y annulaient, et la
    meme valeur deux fois de suite n'y faisait rien. */
function couper(p: any, muet: boolean) {
  p.provider?.setMuted?.(muet);
}

/* Le refus de Safari se retient le temps de la visite : sinon chaque
   bande-annonce repasserait par une seconde de pause. */
const REFUS = "aniscroll:trailer-son-refuse";
function sonRefuse(): boolean {
  try {
    return sessionStorage.getItem(REFUS) === "1";
  } catch {
    return false;
  }
}
function retiensRefus() {
  try {
    sessionStorage.setItem(REFUS, "1");
  } catch {
    /* stockage refuse : on redemandera */
  }
}

/** Le son coupe voulu par le visiteur (meme cle que le lecteur des episodes). */
function muetVoulu(): boolean {
  try {
    return localStorage.getItem("aniscroll:muted") === "1";
  } catch {
    return false;
  }
}

const S: Record<string, CSSProperties> = {
  cadre: {
    position: "relative",
    aspectRatio: "16/9",
    overflow: "hidden",
    WebkitMaskImage: COINS_MASK,
    maskImage: COINS_MASK,
    WebkitMaskSize: "100% 100%",
    maskSize: "100% 100%",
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
  /* Sans voile sombre (17/12/2026, Luc) : la vignette telle quelle. */
  centre: {
    position: "absolute",
    inset: 0,
    display: "grid",
    placeItems: "center",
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
