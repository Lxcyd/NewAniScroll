import { ANIME_LANG_KEY } from "@/lib/prefs/animeLangPref";

/**
 * L'ADRESSE D'UNE ALERTE (`adresseDe`, textes.ts) : `…#n=<cle>`, plus `&l=vf`. Lue avant tout le reste
 * par le script de _document, qui la nettoie ; la page ouverte la lit elle-meme (appui.ts).
 */
export type Adresse = { cle: string; vf: boolean };

export function lisAdresse(u: URL): Adresse | null {
  const cle = u.hash.match(/[#&]n=([^&]+)/)?.[1];
  if (!cle) return null;
  try {
    return { cle: decodeURIComponent(cle), vf: /[#&]l=vf\b/.test(u.hash) };
  } catch {
    return null;
  }
}
/** Le `#` d'origine (`#friends`) reste. */
export const sansAdresse = (hash: string) => hash.replace(/([#&])n=[^&]*/, "$1").replace(/&l=vf\b/, "").replace(/[#&]+$/, "").replace("#&", "#");

/** La VF est posee ici : le script qui choisit la source passe juste apres (earlySource.ts). */
export const APPUI_SCRIPT = `(function(){try{var h=location.hash,m=h.match(/[#&]n=([^&]+)/);if(!m)return;var vf=/[#&]l=vf\\b/.test(h);window.__asAppui={cle:decodeURIComponent(m[1]),vf:vf};var a=location.pathname.match(/\\/anime\\/watch\\/(\\d+)/);if(vf&&a){var k="${ANIME_LANG_KEY}",s=JSON.parse(localStorage.getItem(k)||"{}")||{};s[a[1]]="vf";localStorage.setItem(k,JSON.stringify(s))}h=h.replace(/([#&])n=[^&]*/,"$1").replace(/&l=vf\\b/,"").replace(/[#&]+$/,"").replace("#&","#");history.replaceState(history.state,"",location.pathname+location.search+h)}catch(e){}})()`;

/** Ce que le script a lu, une fois. */
export function prendsAdresse(): Adresse | null {
  const w = window as unknown as { __asAppui?: Adresse };
  const a = w.__asAppui ?? null;
  delete w.__asAppui;
  return a;
}
