/**
 * Le manifeste, demande AVANT que hls.js n'existe — et servi depuis la memoire.
 *
 * Chronologie mesuree le 20/09/2026 (ansembed, profil neuf) : l'extraction rend
 * l'adresse du master, puis le lecteur monte, puis hls.js se reveille et
 * demande ce master — 1 a 3 s rien que pour lui sur le CDN vidmoly, suivis de
 * la variante. Or l'adresse est connue des la fin de l'extraction : ces deux
 * allers-retours peuvent courir PENDANT le montage du lecteur, voire pendant
 * que la personne lit encore la page info.
 *
 * D'ou ce petit magasin, et un `loader` hls.js qui le consulte. On ne pouvait
 * pas se contenter du cache HTTP du navigateur : ces reponses sont servies sans
 * en-tete de cache utilisable, et une seconde requete repartirait sur le
 * reseau.
 *
 * Ce qu'on NE fait pas : garder longtemps. Le jeton du master est lie a l'IP et
 * a l'instant ; au-dela de PEREMPTION_MS l'entree est jetee et hls.js refait sa
 * requete normalement. Mieux vaut un aller-retour qu'un manifeste perime.
 */

/* Alignee sur la duree de vie de l'extraction qu'elle sert (60 s, cf.
   `warmExtractions` dans lib/clientVidmoly.js). Elle valait 30 s, soit la
   MOITIE : une chauffe consommee entre 30 et 60 s apres coup rendait alors une
   URL parfaitement valable et un manifeste deja jete, donc l'aller-retour CDN
   qu'on venait de supprimer, repaye. Les deux memoires parlent du meme jeton —
   elles doivent expirer ensemble. Au-dela, c'est l'URL elle-meme qui est
   perimee et hls.js a raison de tout redemander. */
const PEREMPTION_MS = 60_000;

/** Les playlists de variante annoncees par un master (vide si ce n'en est pas un). */
function variantesDe(master: string): string[] {
  const lignes = master.split("\n").map((l) => l.trim());
  const out: { uri: string; bw: number }[] = [];
  lignes.forEach((l, i) => {
    if (!l.startsWith("#EXT-X-STREAM-INF:")) return;
    const uri = lignes.slice(i + 1).find((x) => x && !x.startsWith("#"));
    const bw = Number(/BANDWIDTH=(\d+)/.exec(l)?.[1] || 0);
    if (uri) out.push({ uri, bw });
  });
  /* La meilleure qualite D'ABORD (10/12/2026) : c'est elle que le lecteur
     prend (depart au niveau max, cf. startEstimate). Dans l'ordre du
     manifeste, elle pouvait tomber hors des quatre premieres. */
  return out.sort((a, b) => b.bw - a.bw).map((v) => v.uri);
}

type Entree = { texte: string; at: number };

const magasin = new Map<string, Entree>();
const enVol = new Map<string, Promise<string | null>>();

function frais(e: Entree | undefined): e is Entree {
  return !!e && Date.now() - e.at < PEREMPTION_MS;
}

/**
 * Les playlists que le SERVEUR a deja lues (15/12/2026, phase 3 du plan lecture
 * rapide) : /source frembed sonde le master et sa 1re variante avant de
 * repondre, et renvoie leur texte (`streams[].manifestes`). Les deposer ici
 * epargne au navigateur ces deux allers-retours au CDN (253 + 151 ms mesures).
 * Seulement des playlists (#EXTM3U), et jamais par-dessus une entree fraiche.
 */
export function semeManifestes(m: Record<string, string> | null | undefined): void {
  if (typeof window === "undefined" || !m || typeof m !== "object") return;
  for (const [url, texte] of Object.entries(m)) {
    if (typeof texte !== "string" || !/^\s*#EXTM3U/.test(texte) || frais(magasin.get(url))) continue;
    magasin.set(url, { texte, at: Date.now() });
  }
}

/** Va chercher un manifeste et le garde. Sans effet s'il est deja en memoire. */
export function prechargeManifeste(url: string, opts: { variantes?: number } = {}): void {
  if (typeof window === "undefined" || !url) return;
  if (frais(magasin.get(url)) || enVol.has(url)) return;
  const p = fetch(url, { referrerPolicy: "no-referrer", priority: "high" } as any)
    .then(async (r) => {
      if (!r.ok) return null;
      const texte = await r.text();
      if (!/^\s*#EXTM3U/.test(texte)) return null;
      magasin.set(url, { texte, at: Date.now() });
      /* Et les variantes dans la foulee : un master ne se joue pas, il annonce.
         hls.js demanderait ensuite la playlist du niveau choisi — un
         aller-retour de plus sur le meme CDN lent.
         TOUTES, pas seulement celle qu'on predit : mesure du 20/09/2026 sur
         Frieren, notre calcul designait `_l` et hls.js a demande `_n`. Predire
         son choix demande de rejouer son ABR (estimation memorisee, ordre du
         manifeste, `firstLevel`), et se tromper coute justement l'aller-retour
         qu'on voulait supprimer. Une playlist de variante pese 1 a 3 Ko : les
         prendre toutes est plus simple ET toujours juste. Plafonnees a quatre,
         par prudence sur un manifeste bavard. */
      variantesDe(texte)
        /* `variantes: 1` (flux proxifie, 11/12/2026) : la meilleure seule,
           celle ou le lecteur demarre — chaque playlist de plus serait une
           requete Worker que hls.js n'aurait pas faite. */
        .slice(0, opts.variantes ?? 4)
        .forEach((uri) => {
          try {
            prechargeManifeste(new URL(uri, url).toString());
          } catch {
            /* URI relative illisible : hls.js s'en chargera */
          }
        });
      return texte;
    })
    .catch(() => null)
    .finally(() => {
      enVol.delete(url);
    });
  enVol.set(url, p);
}

/** Lit un manifeste ET le garde (12/12/2026) : memoire, sinon requete deja en
    vol, sinon reseau. La fiche le lisait par un fetch a elle, sans le garder :
    le lecteur redemandait master et playlists au clic. */
export function lisManifeste(url: string): Promise<string | null> {
  const texte = manifesteEnMemoire(url);
  if (texte) return Promise.resolve(texte);
  prechargeManifeste(url, { variantes: 0 });
  return enVol.get(url) ?? Promise.resolve(null);
}

/** Le texte deja en memoire pour cette adresse, ou `null`. */
export function manifesteEnMemoire(url: string): string | null {
  const e = magasin.get(url);
  return frais(e) ? e.texte : null;
}

/**
 * Le chargeur de PLAYLISTS (`pLoader`) a donner a hls.js : il sert depuis la
 * memoire quand il peut, et delegue le reste au chargeur d'origine. Jamais en
 * `loader` : un chargeur de segments maison coupe la lecture progressive
 * (cf. HLS_PROGRESSIVE dans UniversalPlayer). Ecrit comme
 * une sous-classe pour ne rien avoir a reimplementer — hls.js appelle `load`
 * avec ses propres rappels, et on se contente de repondre a sa place.
 */
export function fabriqueLoader(Hls: any) {
  const Base = Hls.DefaultConfig.loader;
  return class LoaderAvecMemoire extends Base {
    load(contexte: any, config: any, rappels: any) {
      const texte = contexte?.url ? manifesteEnMemoire(contexte.url) : null;
      // Les playlists seulement : un segment est binaire et ne passe pas par
      // ce magasin.
      if (texte && contexte.responseType !== "arraybuffer") {
        const debut = performance.now();
        const stats = {
          ...(this.stats || {}),
          loading: { start: debut, first: debut, end: debut },
          parsing: { start: debut, end: debut },
          total: texte.length,
          loaded: texte.length,
          retry: 0,
          chunkCount: 0,
          bwEstimate: 0,
          aborted: false,
        };
        // Asynchrone : hls.js n'attend pas d'etre rappele depuis son propre
        // appel a `load` (il pose ses gestionnaires juste apres).
        Promise.resolve().then(() => {
          rappels.onSuccess(
            { url: contexte.url, data: texte },
            stats,
            contexte,
            null,
          );
        });
        return;
      }
      super.load(contexte, config, rappels);
    }
  };
}
