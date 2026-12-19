import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { animeIdOf } from "@/lib/fiche/viewport";
import { useAffichesGrises } from "@/lib/prefs/couverturePrefs";
import SERVERS from "@/lib/servers";

/**
 * LES AFFICHES GRISES (19/12/2026, demande de Luc) : grise l'image de chaque
 * anime dont on n'est pas CERTAIN de connaitre tous les lecteurs. Monte par _app
 * pour l'admin seul ; un visiteur ne telecharge ni ce code ni la liste.
 *
 * Aucune page a retoucher : les cartes se reperent deja (lien de fiche ou
 * `data-anime-preview`). On pose un attribut dessus, une regle CSS fait le reste,
 * et le survol dit ce qui manque. Donnees : tools/sondes/couverture.mts.
 */
type Couverture = { lecteurs: string[]; complets: number[]; manque: Record<string, string> };

const ATTR = "data-lecteurs-manquent";
const CARTES = '[data-anime-preview], a[href*="/anime/"]';
const nomDe = (id: string) => {
  const s = (SERVERS as any[]).find((x) => x.id === id);
  return s ? `${s.name} ${String(s.lang).toUpperCase()}` : id;
};

export default function AffichesGrises() {
  const on = useAffichesGrises();
  const { t } = useTranslation();

  useEffect(() => {
    if (!on) return;
    const ac = new AbortController();
    let obs: MutationObserver | null = null;
    let attente = 0;
    fetch("/api/v2/admin/couverture", { signal: ac.signal })
      .then((r) => (r.ok ? (r.json() as Promise<Couverture>) : null))
      .then((d) => {
        if (!d || ac.signal.aborted) return;
        const complets = new Set(d.complets);
        const texte = (id: number) => {
          const m = d.manque[id];
          if (!m) return t("settings.browsing.coverageUnknown");
          if (m === "?") return t("settings.browsing.coverageNoCount");
          const l = m.split(",").map((x) => {
            const [i, n] = x.split(":");
            const nom = nomDe(d.lecteurs[Number(i)]);
            return n ? `${nom} (${n} ep.)` : nom;
          });
          return `${t("settings.browsing.coverageMissing")} ${l.join(", ")}`;
        };
        const marque = () => {
          attente = 0;
          document.querySelectorAll(CARTES).forEach((el) => {
            const id = animeIdOf(el);
            const x = id && !complets.has(id) ? texte(id) : null;
            const avant = el.getAttribute(ATTR);
            if (x === avant) return;
            // Le `title` de la page n'est jamais remplace, le notre se met a jour.
            const aNous = !el.hasAttribute("title") || el.getAttribute("title") === avant;
            if (x) {
              el.setAttribute(ATTR, x);
              if (aNous) el.setAttribute("title", x);
            } else {
              el.removeAttribute(ATTR);
              if (aNous) el.removeAttribute("title");
            }
          });
        };
        marque();
        obs = new MutationObserver(() => {
          if (!attente) attente = window.setTimeout(marque, 200);
        });
        obs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["href", "data-anime-preview"] });
      })
      .catch(() => {});
    return () => {
      ac.abort();
      obs?.disconnect();
      window.clearTimeout(attente);
      document.querySelectorAll(`[${ATTR}]`).forEach((el) => {
        if (el.getAttribute("title") === el.getAttribute(ATTR)) el.removeAttribute("title");
        el.removeAttribute(ATTR);
      });
    };
  }, [on, t]);

  return on ? <style>{`[${ATTR}] img{filter:grayscale(1) brightness(.75)}`}</style> : null;
}
