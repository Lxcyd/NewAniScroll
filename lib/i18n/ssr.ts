/**
 * LE RENDU SERVEUR EN FRANÇAIS (07/12/2026, docs/AFFICHAGE-DIAGNOSTIC.md).
 *
 * Jusqu'ici le HTML de `/fr/...` sortait en anglais : i18next est un singleton
 * (lib/i18n/config.ts), et deux rendus serveur concurrents (Fluid : plusieurs
 * requêtes par instance) ne peuvent pas lui donner deux langues. Le visiteur
 * voyait les libellés en anglais ~110-250 ms, puis la bascule.
 *
 * Ici : UNE INSTANCE PAR REQUÊTE, créée par pages/_document.tsx et passée au
 * fournisseur (I18nProvider) — `useTranslation()` lit l'instance du contexte,
 * jamais le singleton. Elle note chaque chaîne française LUE pendant le rendu ;
 * le document embarque ces seules chaînes (`window.__I18N_SSR`), pour que le
 * client hydrate avec exactement le même texte, sans attendre le paquet
 * complet (39 ko compressés, chargé ensuite comme avant).
 *
 * Fichier serveur seulement : il importe fr.json en entier.
 */
import { createInstance, type i18n as I18n } from "i18next";

import en from "../../locales/en.json";
import fr from "../../locales/fr.json";

const RESOURCES = { en: { translation: en }, fr: { translation: fr } } as const;

export type SsrLang = "fr";

/** Ce que le document embarque : la langue et l'arbre partiel des chaînes lues. */
export type I18nSnapshot = { lang: SsrLang; res: Record<string, unknown> };

/** Le nom de la variable globale lue par lib/i18n/config.ts. */
export const SSR_GLOBAL = "__I18N_SSR";

function setPath(root: Record<string, any>, key: string, value: unknown) {
  const parts = key.split(".");
  let node = root;
  for (let i = 0; i < parts.length - 1; i++) {
    const p = parts[i];
    if (typeof node[p] !== "object" || node[p] === null) node[p] = {};
    node = node[p];
  }
  /* Copie : un objet lu (`returnObjects`) est celui du magasin partagé par
     toutes les requêtes ; les feuilles posées ensuite ne doivent pas l'écrire. */
  node[parts[parts.length - 1]] = typeof value === "object" && value !== null ? structuredClone(value) : value;
}

export function createServerI18n(lang: SsrLang): { instance: I18n; snapshot: () => I18nSnapshot } {
  const instance = createInstance();
  instance.init({
    resources: RESOURCES as any,
    lng: lang,
    fallbackLng: "en",
    supportedLngs: ["en", "fr"],
    initAsync: false,
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  });

  /* Chaque recherche de clé passe par le magasin (traductions, pluriels
     `_one`/`_other`, contextes, `returnObjects`) : on garde celles qui ont
     trouvé une valeur française, avec cette valeur. */
  const used = new Map<string, unknown>();
  const store: any = instance.services.resourceStore;
  const getResource = store.getResource.bind(store);
  store.getResource = (lng: string, ns: string, key: unknown, options?: unknown) => {
    const v = getResource(lng, ns, key, options);
    if (lng === lang && ns === "translation" && typeof key === "string" && v !== undefined) used.set(key, v);
    return v;
  };

  return {
    instance,
    snapshot: () => {
      const res: Record<string, unknown> = {};
      /* Les plus courtes d'abord : un objet entier (`returnObjects`) puis ses
         feuilles déjà dedans ne se marchent pas dessus. */
      [...used.keys()].sort((a, b) => a.length - b.length).forEach((k) => setPath(res, k, used.get(k)));
      return { lang, res };
    },
  };
}

/** Pour un `<script>` en ligne : rien qui ferme la balise ou casse le JS. */
/* Échappements écrits par codes : `<`, et les deux séparateurs de ligne
   Unicode (U+2028, U+2029) que JSON laisse passer mais pas un script. */
const BS = String.fromCharCode(92);
const ESCAPES: Array<[RegExp, string]> = [
  [/</g, BS + "u003c"],
  [new RegExp(String.fromCharCode(0x2028), "g"), BS + "u2028"],
  [new RegExp(String.fromCharCode(0x2029), "g"), BS + "u2029"],
];
export function inlineJson(v: unknown): string {
  return ESCAPES.reduce((s, [re, to]) => s.replace(re, to), JSON.stringify(v));
}
