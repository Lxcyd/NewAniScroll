/** Ouvre le panneau des notifications de la barre du bas (BarreOnglets), d'ou que l'on soit. */
export const CLOCHE_EVENT = "aniscroll:cloche";
export const ouvreCloche = () => window.dispatchEvent(new Event(CLOCHE_EVENT));
