/**
 * /w/sb/<id> — LES VIGNETTES DE LA BARRE DE LECTURE D'UNE BANDE-ANNONCE YOUTUBE
 * (17/12/2026, Luc : « il manque la preview image »).
 *
 * YouTube publie pour chaque video des planches de vignettes (i.ytimg.com/sb/…)
 * lisibles par n'importe qui, mais a une adresse SIGNEE qu'on ne trouve que dans
 * la page watch de la video — que le navigateur ne peut pas lire (CORS). Ce
 * point la lit pour lui et rend un WebVTT de vignettes, le format que Vidstack
 * prend tel quel (`thumbnails`).
 *
 * CE QUE CA COUTE, mesure le 17/12 sur la page de dQw4w9WgXcQ : 1,4 Mo, dont
 * l'adresse cherchee a ~846 Ko. Lu EN FLUX, et la lecture s'arrete des qu'elle
 * est trouvee (avec la duree, juste apres) : ~850 Ko decodes, une recherche par
 * morceau. Puis le cache devant le Worker (`[cache]` de wrangler.toml) garde la
 * reponse CACHE_S : un passage suivant ne fait pas tourner le Worker (une
 * requete au quota, zero CPU). Demande seulement quand une bande-annonce est
 * LANCEE (TrailerVidstack), pas a chaque fiche ouverte.
 *
 * Les adresses signees vivent quelques heures (les planches repondent
 * max-age=21600) : on ne garde la reponse que 5 h.
 */

const CACHE_S = 5 * 3600;
/** Pas d'adresse (video sans planches, page de consentement…) : redemande dans 1 h. */
const CACHE_ECHEC_S = 3600;
const MARQUE = '"playerStoryboardSpecRenderer":{"spec":"';
const MARQUE_DUREE = '"approxDurationMs":"';
/** Au-dela, on renonce : la page a change de forme. */
const LIMITE_OCTETS = 2_500_000;
/** Largeur de vignette visee : la plus petite planche au moins aussi large. */
const LARGEUR_VISEE = 160;

function entetes(extra = {}) {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    ...extra,
  };
}

function reponse(texte, status, maxAge, type = "text/vtt; charset=utf-8") {
  return new Response(texte, {
    status,
    headers: entetes({
      "Content-Type": type,
      "Cache-Control": maxAge > 0 ? `public, max-age=${maxAge}` : "no-store",
    }),
  });
}

/** Lit la page en flux jusqu'a avoir la spec et la duree, puis coupe. */
async function lireSpec(id) {
  const res = await fetch(`https://www.youtube.com/watch?v=${id}&hl=en`, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
      "Accept-Language": "en",
      // Sans ce cookie, une IP europeenne recoit la page de consentement.
      Cookie: "CONSENT=YES+1; SOCS=CAI",
    },
  });
  if (!res.ok || !res.body) return { statut: res.status };
  const lecteur = res.body.getReader();
  const r = await chercher(lecteur);
  return { statut: 200, ...r };
}

/**
 * Cherche les deux marques dans le flux, dans une fenetre glissante (les 4 Ko
 * de la fin du morceau precedent + le morceau) : jamais la page entiere en
 * memoire. La duree peut venir avant OU apres la spec selon la page.
 */
export async function chercher(lecteur) {
  const dec = new TextDecoder();
  let fen = "";
  let lus = 0;
  let spec = null;
  let dureeMs = 0;
  let specA = 0;
  try {
    for (;;) {
      const { done, value } = await lecteur.read();
      if (done) break;
      lus += value.byteLength;
      fen = fen.slice(-4096) + dec.decode(value, { stream: true });
      if (!spec) {
        const i = fen.indexOf(MARQUE);
        if (i >= 0) {
          const debut = i + MARQUE.length;
          const fin = fen.indexOf('"', debut);
          if (fin >= 0) {
            spec = fen.slice(debut, fin);
            specA = lus;
          }
        }
      }
      if (!dureeMs) {
        const j = fen.indexOf(MARQUE_DUREE);
        if (j >= 0) {
          const d = parseInt(fen.slice(j + MARQUE_DUREE.length, j + MARQUE_DUREE.length + 12), 10);
          if (Number.isFinite(d) && d > 0) dureeMs = d;
        }
      }
      if (spec && dureeMs) break;
      // La duree n'est qu'un confort (vignettes calees sur la fin) : on ne lit
      // pas toute la page pour elle.
      if (spec && lus - specA > 200_000) break;
      if (lus > LIMITE_OCTETS) break;
    }
  } finally {
    lecteur.cancel().catch(() => {});
  }
  return { spec, dureeMs };
}

/** spec -> WebVTT. Format : base|w#h#nb#cols#lignes#intervalle#nom#sigh|… */
export function specVersVtt(specBrute, dureeMs) {
  const spec = specBrute.replace(/\\u0026/g, "&").replace(/\\\//g, "/");
  const [base, ...niveaux] = spec.split("|");
  if (!base || !niveaux.length) return null;
  const lus = niveaux.map((n, L) => {
    const [w, h, nb, cols, lignes, intervalle, nom, sigh] = n.split("#");
    return { L, w: +w, h: +h, nb: +nb, cols: +cols, lignes: +lignes, intervalle: +intervalle, nom, sigh };
  });
  const valides = lus.filter((n) => n.w > 0 && n.h > 0 && n.nb > 0 && n.cols > 0 && n.lignes > 0);
  if (!valides.length) return null;
  const niveau =
    valides.filter((n) => n.w >= LARGEUR_VISEE).sort((a, b) => a.w - b.w)[0] ||
    valides.sort((a, b) => b.w - a.w)[0];
  const pas = niveau.intervalle > 0 ? niveau.intervalle : dureeMs > 0 ? dureeMs / niveau.nb : 0;
  if (!(pas > 0)) return null;
  const parPlanche = niveau.cols * niveau.lignes;
  const sep = base.includes("?") ? "&" : "?";
  const planche = (k) => {
    const n = niveau.nom.includes("$M") ? niveau.nom.replace("$M", String(k)) : niveau.nom;
    const url = base.replace("$L", String(niveau.L)).replace("$N", n);
    return niveau.sigh ? `${url}${sep}sigh=${encodeURIComponent(niveau.sigh)}` : url;
  };
  const hms = (ms) => {
    const t = ms / 1000;
    const hh = Math.floor(t / 3600);
    const mm = Math.floor((t % 3600) / 60);
    const ss = (t % 60).toFixed(3).padStart(6, "0");
    return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}:${ss}`;
  };
  let vtt = "WEBVTT\n";
  for (let i = 0; i < niveau.nb; i++) {
    const debut = i * pas;
    if (dureeMs > 0 && debut >= dureeMs) break;
    const fin = dureeMs > 0 ? Math.min(dureeMs, (i + 1) * pas) : (i + 1) * pas;
    const k = i % parPlanche;
    const x = (k % niveau.cols) * niveau.w;
    const y = Math.floor(k / niveau.cols) * niveau.h;
    vtt += `\n${hms(debut)} --> ${hms(fin)}\n${planche(Math.floor(i / parPlanche))}#xywh=${x},${y},${niveau.w},${niveau.h}\n`;
  }
  return vtt;
}

export async function handleStoryboard(pathname) {
  const id = pathname.slice("/w/sb/".length);
  if (!/^[\w-]{11}$/.test(id)) return reponse("bad id", 400, 0, "text/plain");
  const { statut, spec, dureeMs } = await lireSpec(id);
  if (statut !== 200) return reponse(`youtube ${statut}`, 502, 0, "text/plain");
  const vtt = spec ? specVersVtt(spec, dureeMs || 0) : null;
  if (!vtt) return reponse("no storyboard", 404, CACHE_ECHEC_S, "text/plain");
  return reponse(vtt, 200, CACHE_S);
}
