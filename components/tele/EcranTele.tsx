import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { getDataSaver } from "@/lib/prefs/dataSaver";
import { loadHlsLibrary } from "@/lib/watch/playerCode";
import { heureTele, lisEtat, pose, useTele, type Media, type Piste } from "@/lib/tele/etat";
import { rgba, useReglages } from "@/lib/tele/reglages";
import { chargeRepliques, type Replique } from "@/lib/tele/repliques";
import { bascule, cherche, montreImage } from "@/lib/tele/seance";
import { Icone } from "./icones";
import { peutLireHlsNatif } from "@/lib/watch/nativeHls";

/** La tele dessinee, avec dedans ce qu'elle montre. */
export default function EcranTele() {
  const { t } = useTranslation();
  const media = useTele((e) => e.media);
  const charge = useTele((e) => e.charge);
  const segment = useTele((e) => (e.charge ? undefined : e.segments.find((s) => (s.type === "op" || s.type === "ed") && e.temps >= s.start && e.temps < s.end - 1)));
  /* Cet ordinateur lit et envoie deja l'episode : une seconde lecture le ferait saccader. */
  const parOrdi = useTele((e) => e.parOrdi);
  const lecture = useTele((e) => e.lecture);
  const piste = useTele((e) => e.media?.pistes[e.piste]);
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const f = () => setVisible(!document.hidden);
    f();
    document.addEventListener("visibilitychange", f);
    return () => document.removeEventListener("visibilitychange", f);
  }, []);
  const vue = useTele((e) => e.vue);
  const [sansApercu, setSansApercu] = useState("");
  /** L'adresse dont l'apercu montre une image, a l'heure de la tele. */
  const [montree, setMontree] = useState("");
  if (!media) return null;
  const video = media.url && !charge && !parOrdi && !getDataSaver() && sansApercu !== media.url;
  const fixe = video || charge ? (vue?.cle === cleVue(media) ? vue.image : null) : media.image;
  return (
    <div className="as-tele-cadre">
      <div className="relative aspect-video overflow-hidden rounded-[6px] bg-[#18181f]">
        {/* Jamais la miniature de l'episode a la place de l'image (Luc, 26/12/2026), sauf sans apercu possible. */}
        {fixe ? <img src={fixe} alt="" className="absolute inset-0 h-full w-full object-cover" /> : null}
        {video && visible && <Direct key={media.url} media={media} onMorte={() => setSansApercu(media.url)} onImage={(la) => setMontree(la ? media.url : "")} />}
        {/* L'apercu en retard : un sous-titre seul sur du noir ne veut rien dire (Luc, 27/12/2026). */}
        {piste && !charge && visible && (!video || montree === media.url) && <Repliques key={piste.src} piste={piste} />}
        {!charge && (
          <button type="button" onClick={bascule} aria-label={t(lecture ? "tele.pauseTv" : "tele.playTv")} className="absolute inset-0 grid cursor-pointer place-items-center text-white">
            {!lecture && (
              <span className="grid h-14 w-14 place-items-center rounded-full bg-black/60">
                <Icone nom="lecture" taille={24} />
              </span>
            )}
          </button>
        )}
        {charge && (
          <div className="absolute inset-0 grid place-items-center bg-black/50 font-karla text-sm font-bold">
            <span role="status">{t("tele.loading")}</span>
          </div>
        )}
        {segment && (
          <button type="button" onClick={() => cherche(segment.end)} className="absolute right-2.5 top-2.5 rounded-full bg-white px-3.5 py-1.5 font-karla text-[13px] font-bold text-[#0e0e16] hover:bg-white/90">
            {t(segment.type === "op" ? "player.skipIntro" : "player.skipOutro")}
          </button>
        )}
      </div>
    </div>
  );
}

const SAUTS_MAX = 5;
const cleVue = (m: Media) => `${m.aniId}:${m.episode}`;
/** L'image affichee, en petit. Une video d'un autre site sans autorisation ne se laisse pas copier. */
function copie(v: HTMLVideoElement, large: number, qualite: number): string | null {
  if (v.readyState < 2 || !v.videoWidth) return null;
  try {
    const c = document.createElement("canvas");
    c.width = large;
    c.height = Math.round((large * v.videoHeight) / v.videoWidth);
    c.getContext("2d")!.drawImage(v, 0, 0, c.width, c.height);
    return c.toDataURL("image/webp", qualite);
  } catch {
    return null;
  }
}
function retiensVue(v: HTMLVideoElement, m: Media) {
  const image = copie(v, 640, 0.75);
  if (image) pose({ vue: { cle: cleVue(m), image } });
}

/** La meme video, muette, calee sur la tele. Elle ne commande jamais rien : au moindre refus,
    ou si le reseau ne suit pas, l'image fixe reste seule. */
function Direct({ media, onMorte, onImage }: { media: Media; onMorte: () => void; onImage: (la: boolean) => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [prete, setPrete] = useState(false);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    let fini = false;
    let hls: any = null;
    const abandonne = () => !fini && onMorte();
    if (media.natif && !peutLireHlsNatif()) return void abandonne();
    if (media.hls && !media.natif) {
      loadHlsLibrary()
        .then(({ default: Hls }) => {
          if (fini) return;
          if (!Hls.isSupported()) return abandonne();
          hls = new Hls({ startLevel: 0, renderTextTracksNatively: false, maxBufferLength: 20, backBufferLength: 20, startPosition: lisEtat().temps });
          hls.autoLevelCapping = 0; // la plus basse qualite suffit a cette taille
          hls.on(Hls.Events.ERROR, (_: unknown, d: any) => d.fatal && abandonne());
          /* Les sous-titres du flux s'ajoutaient aux notres (Luc, 26/12/2026). */
          hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, () => {
            hls.subtitleDisplay = false;
            hls.subtitleTrack = -1;
          });
          hls.loadSource(media.url);
          hls.attachMedia(v);
        })
        .catch(abandonne);
    } else v.src = media.url;

    /* Un saut : cette petite image est prete bien avant celle de la tele, qui l'affiche en attendant. */
    let vise = -1;
    const arrivee = () => {
      if (vise >= 0 && Math.abs(v.currentTime - vise) < 0.5 && Math.abs(heureTele().t - vise) < 0.5) {
        /* La plus belle qui tient dans un message. */
        for (const [large, qualite] of [[854, 0.7], [854, 0.5], [640, 0.5], [480, 0.4]]) {
          const image = copie(v, large, qualite);
          if (!image || montreImage(vise, image)) break;
        }
      }
      vise = -1;
    };
    v.addEventListener("seeked", arrivee);
    const sauts: number[] = [];
    let la = false;
    const cale = () => {
      const image = v.readyState >= 2 && Math.abs(v.currentTime - heureTele().t) < 1.5;
      if (image !== la) onImage((la = image));
      if (v.readyState < 1) return;
      const { t: cible, avance } = heureTele();
      const ecart = v.currentTime - cible;
      /* Prete, mais immobile tant que l'image de la tele ne bouge pas (Luc, 26/12/2026). */
      if (!avance) {
        if (!v.paused) v.pause();
        if (Math.abs(ecart) > 0.3 && (!v.seeking || Math.abs(cible - vise) > 0.3)) {
          if (Math.abs(ecart) > 1) vise = cible;
          v.currentTime = cible;
        }
        return;
      }
      if (v.paused) v.play().catch(() => {});
      if (v.seeking) return;
      const { vitesse } = lisEtat();
      const maintenant = performance.now();
      if (Math.abs(ecart) > 1.2) {
        while (sauts.length && maintenant - sauts[0] > 20000) sauts.shift();
        sauts.push(maintenant);
        if (sauts.length > SAUTS_MAX) return abandonne();
        v.currentTime = cible + 0.3;
      } else v.playbackRate = vitesse * (Math.abs(ecart) < 0.06 ? 1 : 1 - Math.max(-0.25, Math.min(0.25, ecart * 0.6)));
    };
    const id = setInterval(cale, 100);
    return () => {
      fini = true;
      clearInterval(id);
      if (la) onImage(false);
      v.removeEventListener("seeked", arrivee);
      retiensVue(v, media);
      hls?.destroy();
      v.removeAttribute("src");
      v.load();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [media]);
  return (
    <video ref={ref} muted playsInline aria-hidden tabIndex={-1} data-tele-direct="" onPlaying={() => setPrete(true)} onLoadedData={() => setPrete(true)} onError={onMorte} className="absolute inset-0 h-full w-full bg-black object-contain transition-opacity duration-200" style={{ opacity: prete ? 1 : 0 }} />
  );
}

/** Les memes sous-titres que sur la tele, a l'echelle : tout est en % de la hauteur (`dessine`, tele.js). */
function Repliques({ piste }: { piste: Piste }) {
  const r = useReglages();
  const [liste, setListe] = useState<Replique[]>([]);
  const [ici, setIci] = useState<{ t: string; haut: boolean } | null>(null);
  useEffect(() => {
    const ac = new AbortController();
    chargeRepliques(piste, ac.signal).then(setListe, () => {});
    return () => ac.abort();
  }, [piste]);
  useEffect(() => {
    const id = setInterval(() => {
      const t = heureTele().t - r.decalage;
      const la = liste.filter((x) => t >= x.a && t < x.b);
      const texte = la.map((x) => x.t).join("\n");
      setIci((avant) => (avant?.t === texte ? avant : texte ? { t: texte, haut: la.some((x) => x.haut) } : null));
    }, 100);
    return () => clearInterval(id);
  }, [liste, r.decalage]);
  if (!ici) return null;
  return (
    <div data-tele-repliques="" className="pointer-events-none absolute inset-0 whitespace-pre-line text-center font-bold [container-type:size]">
      <p className="absolute inset-x-[4%]" style={{ ...(ici.haut ? { top: "5%" } : { bottom: `${Math.max(5, 100 - r.position)}%` }), fontSize: `${5.4 * (r.taille / 100)}cqh`, lineHeight: 1.3, color: r.couleur, fontFamily: r.police }}>
        <span style={{ background: r.fond ? rgba(r.couleurFond, r.opaciteFond) : undefined, padding: r.fond ? "0.1em 0.4em" : 0, boxDecorationBreak: "clone", WebkitBoxDecorationBreak: "clone", textShadow: r.fond ? "none" : "0 0 2px #000, 0 0 2px #000, 0 1px 3px #000" }}>{ici.t}</span>
      </p>
    </div>
  );
}
