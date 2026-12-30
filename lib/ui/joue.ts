/**
 * Un element arrive depuis `de`, en fondu. Par `element.animate`, donc aussi quand l'appareil annonce des
 * animations reduites, comme le PC de Luc.
 */
export const joue = (e: Element, de: Keyframe, ms: number, delai: number) =>
  e.animate([{ opacity: 0, ...de }, { opacity: 1, ...("transform" in de ? { transform: "none" } : { translate: "0 0" }) }], { duration: ms, delay: delai, easing: "cubic-bezier(.22,1,.36,1)", fill: "backwards" });
