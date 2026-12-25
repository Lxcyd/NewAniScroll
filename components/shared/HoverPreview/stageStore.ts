/**
 * Where each trailer player is currently pointed.
 *
 * WHY A STORE AND NOT A PROP. The player must outlive the card that shows it —
 * that is the whole point of TrailerStage — so it cannot be a child of
 * PreviewCard, which is unmounted the moment the pointer leaves. But the player
 * also cannot simply be MOVED into the open card when one appears: reparenting
 * an iframe reloads its document in every browser, which would throw away
 * exactly the boot we are trying to keep. So the player never moves in the DOM.
 * It lives in a fixed layer beside the card and is TOLD where to draw itself.
 *
 * The card hands over an element rather than a rectangle, and the stage measures
 * it. That is deliberate: the card already travels with the page as it scrolls
 * (see PreviewCard's subscribeRect), and a rectangle captured once would have to
 * be re-sent on every one of those movements, by a second path that could drift
 * out of step with the first. Measuring the real element cannot drift.
 *
 * WHY THE STORE IS KEYED BY SCENE. There used to be exactly one player, which
 * was right while the only caller was the hover preview: one card is open at a
 * time, so one player served all of them. Profile music broke that assumption —
 * it plays for as long as the visitor stays, while cards keep opening and
 * closing underneath it. Sharing one player would mean hovering any poster
 * silently stops the music, and the profile page is full of posters.
 *
 * So a scene is one independent player. Each keeps its own attachment and its
 * own iframe; nothing is shared between them but this module. Adding a scene
 * costs a live iframe, which is why they are named explicitly rather than
 * created on demand — two is a decision, not an accident.
 */

/**
 * `hover2` est la SECONDE PISTE du survol (20/12/2026), pas une autre scène :
 * personne ne la demande par son nom. Les cartes réservent « hover », et
 * {@link laneFor} choisit le lecteur — celui qui a déjà la vidéo, sinon celui
 * qui ne montre rien. Revenir sur l'affiche précédente la retrouve donc chargée.
 */
export type StageScene = "hover" | "hover2" | "music";

export type StageHandlers = {
  /** Live transport state — the card paints its banner whenever this is false. */
  onPlaying: (playing: boolean) => void;
  /** true = this video is unplayable, drop the frame for good. */
  onHide: (hidden: boolean) => void;
  /**
   * How far through the trailer we are, 0 to 1.
   *
   * Only the ambient light wants this, and only because it cannot read the
   * picture: it lights the card from the three still frames YouTube publishes,
   * and this is what tells it which one the video is near.
   */
  onProgress: (p: number) => void;
  /**
   * La copie floutée éclaire enfin la carte : l'affiche peut lui céder la
   * lumière. Elle arrive APRÈS l'image, cf. TrailerStage.
   */
  onGlow?: () => void;
};

export type StageAttachment = {
  /** The slot to draw over. Measured, never captured. */
  el: HTMLElement;
  /** YouTube video id. */
  id: string;
  handlers: StageHandlers;
  /** La liste qui defile autour de l'emplacement (panneau des notifications, 25/12/2026) : le
      lecteur passe au-dessus d'elle, s'arrete a ses bords, et lui rend la molette et le clic. */
  hote?: HTMLElement;
} | null;

const current = new Map<StageScene, StageAttachment>();
const listeners = new Map<StageScene, Set<() => void>>();

function listenersFor(scene: StageScene) {
  let set = listeners.get(scene);
  if (!set) {
    set = new Set();
    listeners.set(scene, set);
  }
  return set;
}

/** Vidéo à démarrer d'avance, cachée et muette. Cf. {@link prepareTrailer}. */
const prepared = new Map<StageScene, string | null>();
/** Dernière vidéo confiée à chaque piste, et quand. */
const lastId = new Map<StageScene, string>();
const usedAt = new Map<StageScene, number>();
const HOVER_LANES: StageScene[] = ["hover", "hover2"];
let secondLane = false;

/** La seconde piste répond : elle peut servir. */
export function openSecondLane(on: boolean) {
  secondLane = on;
}

function laneFor(id: string): StageScene {
  if (!secondLane) return "hover";
  const same = HOVER_LANES.find((l) => lastId.get(l) === id);
  if (same) return same;
  const free = HOVER_LANES.filter((l) => !current.get(l));
  return (free.length ? free : HOVER_LANES).reduce((a, b) =>
    (usedAt.get(b) ?? 0) < (usedAt.get(a) ?? 0) ? b : a,
  );
}

function claim(lane: StageScene, id: string) {
  lastId.set(lane, id);
  usedAt.set(lane, performance.now());
}

function setPrepared(lane: StageScene, id: string | null) {
  if ((prepared.get(lane) ?? null) === id) return;
  prepared.set(lane, id);
  for (const l of listenersFor(lane)) l();
}

/**
 * La souris est sur une affiche : démarrer sa bande-annonce avant l'ouverture
 * de la carte. `null` = elle est partie.
 */
export function prepareTrailer(id: string | null) {
  const lane = id ? laneFor(id) : null;
  for (const l of HOVER_LANES) if (l !== lane) setPrepared(l, null);
  if (!id || !lane) return;
  // Une seule piste, et une carte la tient encore : elle garde son lecteur.
  const held = current.get(lane);
  if (held && held.id !== id) return;
  claim(lane, id);
  setPrepared(lane, id);
}

export function getPrepared(scene: StageScene): string | null {
  return prepared.get(scene) ?? null;
}

export function attachStage(scene: StageScene, next: StageAttachment) {
  const lane = scene === "hover" && next ? laneFor(next.id) : scene;
  if (next) claim(lane, next.id);
  current.set(lane, next);
  for (const l of listenersFor(lane)) l();
}

/**
 * Release the stage, but only if it is still showing what the caller attached.
 *
 * A card closing while another has already opened must not blank the new one —
 * and with a pointer moving between posters, that ordering happens constantly.
 */
export function detachStage(scene: StageScene, el: HTMLElement) {
  for (const lane of scene === "hover" ? HOVER_LANES : [scene]) {
    if (current.get(lane)?.el === el) attachStage(lane, null);
  }
}

export function getStage(scene: StageScene): StageAttachment {
  return current.get(scene) ?? null;
}

export function subscribeStage(scene: StageScene, l: () => void) {
  const set = listenersFor(scene);
  set.add(l);
  return () => {
    set.delete(l);
  };
}
