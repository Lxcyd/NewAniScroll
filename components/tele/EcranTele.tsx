import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { getDataSaver } from "@/lib/prefs/dataSaver";
import { loadHlsLibrary } from "@/lib/watch/playerCode";
import { lisEtat, useTele, type Media } from "@/lib/tele/etat";
import { cherche } from "@/lib/tele/seance";
import { peutLireHlsNatif } from "@/lib/watch/nativeHls";

/** La tele dessinee, avec dedans ce qu'elle montre. */
export default function EcranTele() {
  const { t } = useTranslation();
  const media = useTele((e) => e.media);
  const charge = useTele((e) => e.charge);
  const segment = useTele((e) => (e.charge ? undefined : e.segments.find((s) => (s.type === "op" || s.type === "ed") && e.temps >= s.start && e.temps < s.end - 1)));
  /* Cet ordinateur lit et envoie deja l'episode : une seconde lecture le ferait saccader. */
  const parOrdi = useTele((e) => e.parOrdi);
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const f = () => setVisible(!document.hidden);
    f();
    document.addEventListener("visibilitychange", f);
    return () => document.removeEventListener("visibilitychange", f);
  }, []);
  if (!media) return null;
  return (
    <div className="as-tele-cadre">
      <div className="relative aspect-video overflow-hidden rounded-[6px] bg-[#18181f]">
        {media.image && <img src={media.image} alt="" className="absolute inset-0 h-full w-full object-cover" />}
        {media.url && !charge && !parOrdi && visible && !getDataSaver() && <Direct key={media.url} media={media} />}
        {charge && (
          <div className="absolute inset-0 grid place-items-center bg-black/55 font-karla text-sm font-bold">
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

/** La meme video, muette, calee sur la tele. Elle ne commande jamais rien : au moindre refus,
    ou si le reseau ne suit pas, l'image fixe reste seule. */
function Direct({ media }: { media: Media }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [prete, setPrete] = useState(false);
  const [morte, setMorte] = useState(false);
  useEffect(() => {
    const v = ref.current;
    if (!v || morte) return;
    let fini = false;
    let hls: any = null;
    const abandonne = () => !fini && setMorte(true);
    if (media.natif && !peutLireHlsNatif()) return void abandonne();
    if (media.hls && !media.natif) {
      loadHlsLibrary()
        .then(({ default: Hls }) => {
          if (fini) return;
          if (!Hls.isSupported()) return abandonne();
          hls = new Hls({ startLevel: 0, maxBufferLength: 10, backBufferLength: 0, startPosition: lisEtat().temps });
          hls.autoLevelCapping = 0; // la plus basse qualite suffit a cette taille
          hls.on(Hls.Events.ERROR, (_: unknown, d: any) => d.fatal && abandonne());
          hls.loadSource(media.url);
          hls.attachMedia(v);
        })
        .catch(abandonne);
    } else v.src = media.url;

    let vu = { temps: lisEtat().temps, a: performance.now() };
    const sauts: number[] = [];
    const cale = () => {
      const e = lisEtat();
      const maintenant = performance.now();
      if (e.temps !== vu.temps) vu = { temps: e.temps, a: maintenant };
      if (v.readyState < 1) return;
      if (!e.lecture) {
        if (!v.paused) v.pause();
        if (Math.abs(v.currentTime - e.temps) > 0.5 && !v.seeking) v.currentTime = e.temps;
        return;
      }
      if (v.paused) v.play().catch(() => {});
      if (v.seeking) return;
      // L'heure de la tele n'arrive qu'une fois par seconde : on la prolonge.
      const cible = e.temps + Math.min(2, (maintenant - vu.a) / 1000) * e.vitesse;
      const ecart = v.currentTime - cible;
      if (Math.abs(ecart) > 2) {
        while (sauts.length && maintenant - sauts[0] > 20000) sauts.shift();
        sauts.push(maintenant);
        if (sauts.length > SAUTS_MAX) return abandonne();
        v.currentTime = cible + 0.3;
      } else v.playbackRate = e.vitesse * (Math.abs(ecart) < 0.2 ? 1 : 1 - Math.max(-0.12, Math.min(0.12, ecart * 0.25)));
    };
    const id = setInterval(cale, 500);
    return () => {
      fini = true;
      clearInterval(id);
      hls?.destroy();
      v.removeAttribute("src");
      v.load();
    };
  }, [media, morte]);
  if (morte) return null;
  return (
    <video ref={ref} muted playsInline aria-hidden tabIndex={-1} data-tele-direct="" onPlaying={() => setPrete(true)} onLoadedData={() => setPrete(true)} onError={() => setMorte(true)} className="absolute inset-0 h-full w-full bg-black object-contain transition-opacity duration-200" style={{ opacity: prete ? 1 : 0 }} />
  );
}
