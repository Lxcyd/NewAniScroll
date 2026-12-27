/** Une iframe YouTube pilotee par messages, sans Vidstack : l'apercu au doigt (ApercuVideo) et
    l'explication des lumieres (settings/aides/Ambiance). */
export const ORIGIN = "https://www.youtube-nocookie.com";
export const PLAYING = 1;

/** Le dernier etat connu d'une iframe YouTube, et de quoi lui parler. */
export class Lecteur {
  el: HTMLIFrameElement | null = null;
  pret = false;
  parle = false;
  t = 0;
  vu = 0;
  etat: unknown;
  id: string | null = null;
  envoie(event: string, reste: object) {
    if (this.pret) this.el?.contentWindow?.postMessage(JSON.stringify({ event, ...reste }), ORIGIN);
  }
  dis(func: string, ...args: unknown[]) {
    this.envoie("command", { func, args });
  }
  ecoute() {
    this.envoie("listening", { id: 1, channel: "widget" });
  }
  charge(id: string, a = 0) {
    this.id = null;
    this.t = 0;
    this.dis("loadVideoById", id, a);
  }
  /** Sous-titres automatiques : par video, et une bande blanche dans les lumieres. */
  sansTexte() {
    this.dis("unloadModule", "captions");
    this.dis("unloadModule", "cc");
  }
  /** Son horloge, prolongee entre deux messages. */
  heure() {
    return this.t + (this.etat === PLAYING && this.vu ? (performance.now() - this.vu) / 1000 : 0);
  }
  lis(data: any) {
    this.parle = true;
    const i = data?.info;
    if (i?.videoData?.video_id) this.id = i.videoData.video_id;
    if (typeof i?.currentTime === "number") {
      this.t = i.currentTime;
      this.vu = performance.now();
    }
    const s = data?.event === "onStateChange" ? i : i?.playerState;
    if (s !== undefined) this.etat = s;
  }
  repart() {
    this.pret = true;
    this.parle = false;
    this.id = null;
    this.etat = undefined;
    this.t = 0;
  }
}
