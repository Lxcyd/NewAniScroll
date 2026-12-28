import { comboFromEvent, comboToAction, getKeybindings, type ShortcutAction } from "@/lib/prefs/keybindings";
import { getPlayerPrefs } from "@/lib/prefs/playerPrefs";
import { lisEtat } from "./etat";
import { bascule, cherche, choisisPiste, muet, pisteDeDepart, saute, va, vitesse, volume } from "./seance";

/** Les raccourcis du lecteur, personnalisations comprises, appliques a la tele. Rend `false` si
    l'action n'a pas de sens ici (plein ecran, capture…). */
export function actionTele(action: ShortcutAction): boolean {
  const e = lisEtat();
  if (!e.media) return false;
  const vit = (v: number) => e.capacites.vitesse && void vitesse(Math.min(2, Math.max(0.5, v)));
  const son = (d: number) => e.capacites.volume && volume(Math.min(1, Math.max(0, +(e.volume + d).toFixed(2))));
  const passe = (type: string) => {
    const s = e.segments.find((x) => x.type === type && e.temps < x.end);
    if (s) cherche(s.end);
  };
  const pct = /^seekPct(\d+)$/.exec(action);
  if (pct) {
    if (!e.charge && e.duree > 0) cherche((e.duree * +pct[1]) / 100);
    return true;
  }
  switch (action) {
    case "nextEpisode": void va(1); return true;
    case "prevEpisode": void va(-1); return true;
    case "mute": if (e.capacites.volume) muet(); return true;
    case "volumeUp": son(0.05); return true;
    case "volumeDown": son(-0.05); return true;
    case "rateUp": vit(e.vitesse + 0.25); return true;
    case "rateDown": vit(e.vitesse - 0.25); return true;
    case "rateReset": vit(1); return true;
    case "subtitles": if (e.media.pistes.length) choisisPiste(e.piste >= 0 ? -1 : Math.max(0, pisteDeDepart(e.media))); return true;
  }
  const commande = {
    playPause: bascule,
    seekBackward: () => saute(-getPlayerPrefs().seekStep),
    seekForward: () => saute(getPlayerPrefs().seekStep),
    restart: () => cherche(0),
    skipIntro: () => passe("op"),
    skipOutro: () => passe("ed"),
  }[action as string];
  if (!commande) return false;
  if (!e.charge) commande();
  return true;
}

/** Pour la telecommande ouverte. Le lecteur de la page a la meme ecoute : `defaultPrevented` dit
    qu'il a deja transmis la touche. */
export function touche(e: KeyboardEvent): void {
  const el = e.target as HTMLElement | null;
  if (e.defaultPrevented || ((e.ctrlKey || e.metaKey) && !/^(Control|Meta)/.test(e.code))) return;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(el?.tagName ?? "") || el?.isContentEditable) return;
  if (el?.closest('[role="slider"]:not(.as-capsules)')) return; // le volume se regle aux fleches
  if (e.code === "Space" && el?.matches("button:focus-visible, [role=button]:focus-visible")) return;
  const combo = comboFromEvent(e);
  const action = combo && comboToAction(getKeybindings()).get(combo);
  if (!action || !actionTele(action)) return;
  e.preventDefault();
  e.stopPropagation();
}
