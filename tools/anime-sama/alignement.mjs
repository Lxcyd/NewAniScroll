/**
 * ALIGNEMENT d'une fiche anime-sama sur la chaine AniList, par nombre d'episodes.
 *
 * La fiche anime-sama affiche l'id AniList de l'oeuvre (sa premiere saison).
 * On suit les SEQUEL (formats TV) et on remplit les saisons anime-sama DANS
 * L'ORDRE avec les entrees AniList successives, tant que les comptes tombent
 * juste : saison1 = 25 ep. = AniList S1 (12) + S1 Part 2 (13) => Part 2 est
 * dans saison1 a partir de l'episode 13 (decalage 12).
 *
 * Compter les SEQUEL seuls (« saison N = N-1 suites ») se trompait des
 * qu'AniList coupe une saison en deux parties qu'anime-sama reunit (Spy x
 * Family, Mushoku Tensei, Re:Zero, Tokyo Revengers — audit du 30/10/2026).
 *
 * Des que les comptes divergent, on s'arrete : la suite de la fiche n'a pas
 * d'attente (mieux vaut « on ne sait pas » qu'une saison fausse).
 */

const FORMATS_SUITE = ["TV", "TV_SHORT", "ONA"];

/** Les saisons numerotees, dans l'ordre : saison1, saison2-1, saison2-2, saison3… */
export function saisonsOrdonnees(dossiers) {
  return dossiers
    .map((d) => ({ d, m: d.match(/^saison(\d+)(?:-(\d+))?$/) }))
    .filter((x) => x.m && Number(x.m[1]) > 0)
    .sort((a, b) => Number(a.m[1]) - Number(b.m[1]) || Number(a.m[2] || 0) - Number(b.m[2] || 0))
    .map((x) => x.d);
}

/**
 * UN anime AniList coupe en PLUSIEURS dossiers (28/12/2026, Luc : « on garde les
 * 60 episodes et on prend les saisons a la suite ») : D.Gray-man, 103 episodes,
 * = saison1 (51) + saison2 (52). Rend le nombre de dossiers a prendre a partir de
 * `k`, ou 0. La somme doit tomber EXACTEMENT juste, sur une oeuvre TERMINEE et
 * sans dossier vide : un seul episode manquant decalerait tous les suivants.
 */
function dossiersASuivre(saisons, k, entree) {
  if (entree?.episodes == null || entree.status !== "FINISHED") return 0;
  let somme = 0;
  for (let n = k; n < saisons.length && somme < entree.episodes; n++) {
    if (!saisons[n].nbEp) return 0;
    somme += saisons[n].nbEp;
    if (somme === entree.episodes) return n - k + 1;
  }
  return 0;
}

/** Le morceau « Episode 62 à 143 » du libelle d'une saga (One Piece, Conan). `fin` nul : en cours. */
export function plageLibelle(libelle) {
  const m = /Episode\s+(\d+)\s*(?:à|a)\s*(\d+|\.\.\.)/i.exec(String(libelle || ""));
  if (!m) return null;
  const debut = Number(m[1]), fin = m[2] === "..." ? null : Number(m[2]);
  return fin !== null && fin < debut ? null : { debut, fin }; // libelle faux : Conan s28 « 1168 à 1108 »
}

/**
 * @param saisons  [{dossier, nbEp}] dans l'ordre (nbEp = le panneau le plus fourni, toutes langues)
 * @param chaine   [{id, episodes, status}] : la fiche puis ses SEQUEL successives
 * @returns Map id AniList -> {dossier, decalage}, avec `out.complet` : TOUTES
 *   les saisons alignees et la chaine epuisee (hors entrees pas encore sorties).
 *   Seul un alignement complet peut contredire le resolveur : une saison isolee
 *   peut tomber juste par coincidence quand un cote a une saison que l'autre
 *   n'a pas (Fumoffu, absent de la chaine AniList de Full Metal Panic).
 *   `out.suites` : id -> [{debut, fin, dossier, decalage}], les animes qui
 *   occupent plusieurs dossiers (absents de la Map : une ligne n'en designe qu'un).
 */
export function aligner(saisons, chaine, { decalageAuxBouts = true } = {}) {
  const out = new Map();
  out.complet = false;
  out.suites = new Map();
  let alignees = 0, vides = 0;
  let i = 0;
  let rompu = false; // un compte faux (et non une chaine epuisee) a arrete l'alignement
  let rang = -1, rangRompu = -1;
  for (let k = 0; k < saisons.length; k++) {
    const s = saisons[k];
    rang = k;
    const pris = decalageAuxBouts && s.nbEp && i < chaine.length && chaine[i].episodes > s.nbEp ? dossiersASuivre(saisons, k, chaine[i]) : 0;
    if (pris) {
      let debut = 1;
      out.suites.set(chaine[i].id, saisons.slice(k, k + pris).map((x) => {
        const m = { debut, fin: debut + x.nbEp - 1, dossier: x.dossier, decalage: 1 - debut };
        debut += x.nbEp;
        return m;
      }));
      alignees += pris;
      i++;
      k += pris - 1;
      continue;
    }
    /* Panneau VIDE (affiche par la fiche, episodes.js vide — Diabolik Lovers
       saison1, The Outcast saison4, 31/10/2026) : il tient la place d'UNE
       entree AniList, sans rien servir. Sans lui, tout ce qui suit glissait. */
    if (!s.nbEp) {
      if (i >= chaine.length) break;
      i++;
      vides++;
      continue;
    }
    const debut = i;
    let somme = 0;
    const membres = [];
    while (i < chaine.length && somme < s.nbEp) {
      const e = chaine[i];
      // Episodes inconnus (en cours de diffusion) : seulement en DERNIER, il prend le
      // reste — et jamais comme complement d'une saison deja entamee (Black Clover :
      // 170 ep. AniList, 171 chez eux, la suite en cours etait avalee).
      if (e.episodes == null) {
        if (i !== chaine.length - 1 || membres.length) { rompu = true; rangRompu = rang; i = debut; membres.length = 0; break; }
        membres.push({ id: e.id, decalage: somme });
        somme = s.nbEp;
        i++;
        break;
      }
      membres.push({ id: e.id, decalage: somme });
      somme += e.episodes;
      i++;
    }
    if (rompu) break;
    if (!membres.length) break; // chaine epuisee : anime-sama a des saisons qu'AniList n'a pas (encore)
    const derniereEnCours = chaine[i - 1]?.status === "RELEASING";
    /* Juste = EXACTEMENT. Une tolerance d'un episode faisait coller The Second
       Raid (13 ep.) sur la saison 2 de Full Metal Panic (Fumoffu, 12 ep., absent
       de la chaine AniList) : les saisons de 12 et 13 episodes sont trop
       courantes. Seule exception : anime-sama en retard sur une entree en cours
       de diffusion. Tout autre ecart : on s'arrete, sans attente. */
    const juste = somme === s.nbEp || (somme > s.nbEp && derniereEnCours);
    if (!juste) { rompu = true; rangRompu = rang; i = debut; break; }
    for (const m of membres) out.set(m.id, { dossier: s.dossier, decalage: m.decalage });
    alignees++;
  }
  const reste = chaine.slice(i).filter((e) => e.status !== "NOT_YET_RELEASED");
  const toutesLesSaisons = alignees + vides === saisons.length;
  const chaineEpuisee = reste.length === 0;
  /* COMPLET (seul cas qui peut contredire le resolveur) :
     - toutes les saisons alignees ET la chaine epuisee ; ou, pour les saisons
       (`decalageAuxBouts`), un seul bout qui depasse, jamais un compte faux :
     - toutes les saisons d'anime-sama alignees, AniList a des saisons de plus
       a la fin (pas encore mises en ligne chez eux : Fairies Album) ;
     - toute la chaine AniList consommee, anime-sama a des saisons de plus a la
       fin (pas encore sur AniList, ou hors chaine : ORIENT).
     Un alignement arrete par un compte FAUX reste partiel (Full Metal Panic,
     faux des sa saison 2) — sauf sur la DERNIERE saison d'anime-sama, qui
     ajoute souvent des speciaux a la fin (L'Attaque des Titans saison4 : 30
     ep. pour 16 + 12 sur AniList) : tout ce qui precede est exact. */
  const rompuAuBout = rompu && rangRompu === saisons.length - 1;
  out.complet = alignees > 0 && (
    (!rompu && toutesLesSaisons && chaineEpuisee) ||
    (decalageAuxBouts && ((!rompu && (toutesLesSaisons || chaineEpuisee)) || rompuAuBout))
  );
  return out;
}

/* ── Films et OAV : meme alignement, sur la FRANCHISE triee par date ────────
   Le panneau `film` d'anime-sama porte les films de la franchise, un par
   episode, dans l'ordre de sortie (verifie le 30/10/2026 sur les titres des
   embeds : « Bleach Film 1 Memories of Nobody » … « Film 4 Hell Verse »,
   « S800E01/E02 »). `film`, `film2`… se remplissent comme des saisons.
   OAV : les seules entrees OVA — les SPECIAL d'AniList melent mini-episodes et
   bonus, leurs comptes ne collent presque jamais. */
export const GENRES_HORS_SAISON = [
  { re: /^film(\d*)$/, formats: ["MOVIE"] },
  { re: /^oav(\d*)$/, formats: ["OVA"] },
];
// Les liens qui restent dans la meme histoire (pas CHARACTER, OTHER, ALTERNATIVE, SPIN_OFF).
export const LIENS_FRANCHISE = new Set(["SEQUEL", "PREQUEL", "SIDE_STORY", "PARENT", "SUMMARY"]);
const dateDe = (m) => (m?.startDate?.year || 9999) * 10000 + (m?.startDate?.month || 12) * 100 + (m?.startDate?.day || 31);

/** Panneaux d'un genre (film, film2…) dans l'ordre. */
export function panneauxGenre(dossiers, re) {
  const pans = dossiers.map((d) => ({ d, m: d.match(re) })).filter((x) => x.m);
  /* `film` ET `film1` sur la meme fiche : ordre ambigu (Sword Art Online, ou
     `film` porte « SAO S01E01 » et `film1` « S01E02… »). On ne conclut pas. */
  const rangs = pans.map((x) => Number(x.m[1] || 1));
  if (new Set(rangs).size !== rangs.length) return [];
  return pans.sort((a, b) => Number(a.m[1] || 1) - Number(b.m[1] || 1)).map((x) => x.d);
}
/** La chaine d'un genre : les membres de la franchise de ces formats, par date de sortie. */
export function chaineGenre(membres, formats) {
  return membres
    // Pas encore sorti : ne peut pas etre chez anime-sama (SAO Integral Domain, 2028).
    .filter((m) => m && formats.includes(m.format) && m.status !== "NOT_YET_RELEASED")
    .sort((a, b) => dateDe(a) - dateDe(b))
    .map((m) => ({ id: m.id, episodes: m.episodes ?? null, status: m.status ?? null }));
}

/** La chaine SEQUEL depuis `id` avec un chargeur `media(id)` -> {id, episodes, status, relations}. */
export async function chaineSequel(id, media, max = 30) {
  const chaine = [];
  const vus = new Set();
  let cur = id;
  while (cur && !vus.has(cur) && chaine.length < max) {
    vus.add(cur);
    const m = await media(cur);
    if (!m || m.status === "NOT_YET_RELEASED") break; // annonce : pas chez anime-sama
    chaine.push({ id: m.id, episodes: m.episodes ?? null, status: m.status ?? null });
    cur = suiteTV(m);
    /* Pas de suite TV directe : la suite passe parfois par un FILM (Major S4 ->
       film -> S5). On fait ce seul detour, sans compter le film comme saison. */
    if (!cur) {
      const detour = m.relations?.edges?.find((e) => e.relationType === "SEQUEL" && !FORMATS_SUITE.includes(e.node?.format))?.node?.id;
      if (detour && !vus.has(detour)) {
        vus.add(detour);
        cur = suiteTV(await media(detour));
      }
    }
  }
  return chaine;
}
const suiteTV = (m) => m?.relations?.edges?.find((e) => e.relationType === "SEQUEL" && FORMATS_SUITE.includes(e.node?.format))?.node?.id ?? null;
/** Les ids qu'un parcours de chaine peut demander : suites TV et detours (pour charger par lots). */
export const suitesPossibles = (m) => (m?.relations?.edges || []).filter((e) => e.relationType === "SEQUEL").map((e) => e.node.id);

/* ── Animes en PLUSIEURS dossiers, langue par langue (table as_suite) ──────── */

/**
 * La longueur de chaque dossier. Un dossier numerote a la suite du precedent
 * (Card Captor Sakura VF : saison2 = 36 a 46) compte ses episodes, pas son
 * dernier numero. `panneaux` : [{dossier, langue, nbEp, numMin}].
 */
export function longueurs(dossiers, panneaux) {
  const out = new Map(); // dossier -> { nbEp, base: Map langue -> numeros sautes avant le premier }
  for (const d of dossiers) out.set(d, { nbEp: 0, base: new Map() });
  for (const langue of new Set(panneaux.map((p) => p.langue))) {
    let fin = 0;
    for (const d of dossiers) {
      const p = panneaux.find((x) => x.dossier === d && x.langue === langue);
      if (!p?.nbEp) { fin = NaN; continue; }
      const base = p.numMin > 1 && p.numMin === fin + 1 ? fin : 0;
      out.get(d).base.set(langue, base);
      out.get(d).nbEp = Math.max(out.get(d).nbEp, p.nbEp - base);
      fin = p.nbEp;
    }
  }
  return out;
}

/** Sagas : les numeros sont dans le libelle. Un dossier dont le compte ne colle pas est
    laisse de cote, seul ; les autres restent justes, leurs numeros ne dependent pas de lui. */
function suiteParLibelle(panneaux, dossiers, total) {
  const l = dossiers.map((d) => panneaux.find((p) => p.dossier === d)).filter((p) => p?.nbEp)
    .map((p) => ({ p, plage: plageLibelle(p.libelle) }));
  if (l.filter((x) => x.plage).length < 2 || l[0].plage?.debut !== 1) return [];
  // Libelle faux entre deux justes : l'intervalle vaut s'il fait exactement ce compte.
  l.forEach((x, i) => {
    const a = l[i - 1]?.plage?.fin, b = l[i + 1]?.plage?.debut;
    if (!x.plage && a && b && b - a - 1 === x.p.nbEp) x.plage = { debut: a + 1, fin: b - 1 };
  });
  return l.filter(({ p, plage }, i) => plage && !(p.numMin > 1) && (plage.fin === null
    ? i === l.length - 1 && l[i - 1]?.plage?.fin === plage.debut - 1
    : plage.fin - plage.debut + 1 === p.nbEp && (total == null || plage.fin <= total)))
    .map(({ p, plage }) => ({ ...plage, dossier: p.dossier, decalage: 1 - plage.debut }));
}

/**
 * Les morceaux d'une fiche : [{id, lang, debut, fin, dossier, decalage}].
 * @param chaine   la fiche puis ses SEQUEL (chaineSequel)
 * @param suites   `aligner(...).suites`
 * @param manuel   suites-manuelles.json : { "vostfr": [morceaux], … }, a la place des
 *                 morceaux calcules qu'elles recouvrent
 */
export function suitesDeFiche({ panneaux, dossiers, chaine, suites, manuel = {} }) {
  const out = [];
  const long = longueurs(dossiers, panneaux);
  for (const lang of ["vostfr", "vf"]) {
    const siens = panneaux.filter((p) => p.langue === lang && p.nbEp > 0);
    const parId = new Map();
    for (const [id, morceaux] of suites) {
      const ok = morceaux.filter((m, i) => {
        const p = siens.find((x) => x.dossier === m.dossier);
        if (!p) return false;
        const n = p.nbEp - (long.get(m.dossier).base.get(lang) || 0);
        // Un dossier plus court que l'autre langue n'est sur que s'il est le dernier (doublage en cours).
        return n === m.fin - m.debut + 1 || (i === morceaux.length - 1 && n < m.fin - m.debut + 1);
      }).map((m) => ({ ...m, decalage: m.decalage + (long.get(m.dossier).base.get(lang) || 0) }));
      if (ok.length) parId.set(id, ok);
    }
    if (chaine[0] && !parId.has(chaine[0].id)) {
      const l = suiteParLibelle(siens, dossiers, chaine[0].episodes);
      const m = (manuel[lang] || []).filter((x) => siens.some((p) => p.dossier === x.dossier && p.nbEp === x.nbEp));
      const tous = [...l.filter((x) => !m.some((y) => y.dossier === x.dossier)), ...m.map(({ nbEp, ...x }) => x)];
      if (new Set(tous.map((x) => x.dossier)).size > 1) parId.set(chaine[0].id, tous.sort((a, b) => a.debut - b.debut));
    }
    for (const [id, morceaux] of parId) for (const m of morceaux) out.push({ id, lang, ...m });
  }
  return out;
}

/**
 * correspondances-manuelles.json contre l'etat de player_map : ce qu'il faut ecrire.
 * Un dossier disparu, ou dont le compte a change alors que la ligne compte sur un
 * decalage, suspend la correspondance : rien n'est ecrit, le rapport le dit.
 */
export function appliqueManuelles(lignes, { panneaux, ligne, maintenant }) {
  const aEcrire = [], suspendues = [], cles = new Set();
  for (const m of lignes) {
    const [, slug, dossier, dec] = /^(.+)\/([^/+]+)\+(\d+)$/.exec(m.vers || "") || [];
    if (m.vers) {
      const n = Math.max(0, ...panneaux.filter((p) => p.slug === slug && p.dossier === dossier && p.lang === m.lang).map((p) => Number(p.nb_ep)));
      if (n <= Number(dec) || (Number(dec) > 0 && m.nbEp && n !== m.nbEp)) { suspendues.push(`${m.id} ${m.lang} ${m.vers} (${n} episodes, ${m.nbEp} au controle)`); continue; }
    }
    cles.add(`${m.id}:${m.lang}`);
    const r = ligne.get(`${m.id}:${m.lang}`);
    const prouvee = String(r?.note || "").startsWith("manuel");
    const bonne = prouvee && (m.vers
      ? r.status === "verified" && r.slug === slug && r.season_dir === dossier && Number(r.ep_offset || 0) === Number(dec)
      : r.status === "absent" && Number(r.expires_at) > maintenant + 20 * 86400);
    if (bonne) continue;
    // « hs panel matched by year » : le marqueur que la garde du site accepte deja sur un hors-serie.
    aEcrire.push({ id: m.id, lang: m.lang, status: m.vers ? "verified" : "absent", slug: slug ?? null, dossier: dossier ?? null,
      decalage: Number(dec || 0), nbEp: m.vers && m.nbEp ? m.nbEp - Number(dec) : null,
      note: `manuel : ${m.preuve}${/hs$/.test(dossier || "") ? " (hs panel matched by year)" : ""}` });
  }
  return { aEcrire, suspendues, cles };
}

/**
 * Un dossier qui melange plusieurs animes, ou dont une partie seulement est sure :
 * `numeros` = le n° du dossier pour les episodes 1, 2, 3… -> morceaux d'as_suite.
 * Un dossier dont le compte a change ne donne plus rien.
 */
export function morceauxManuels(entrees, panneaux) {
  const out = [];
  for (const e of entrees) {
    const [slug, dossier] = e.dans.split("/");
    if (!panneaux.some((p) => p.slug === slug && p.dossier === dossier && p.lang === e.lang && Number(p.nb_ep) === e.nbEp)) continue;
    let m = null;
    e.numeros.forEach((n, i) => {
      if (m && n - i - 1 === m.decalage) m.fin = i + 1;
      else out.push(m = { slug, id: e.id, lang: e.lang, debut: i + 1, fin: i + 1, dossier, decalage: n - i - 1 });
    });
  }
  return out;
}

/** Les panneaux (fiche, dossier, decalage, langue) servis a plusieurs animes. */
export function panneauxPartages(lignes) {
  const g = Map.groupBy(lignes.filter((r) => (r.status === "verified" || r.status === "heuristic") && r.slug && r.season_dir),
    (r) => `${r.slug}/${r.season_dir}+${Number(r.ep_offset || 0)} ${r.lang}`);
  const voleuses = [], sansPreuve = [];
  for (const [panneau, l] of g) {
    if (l.length < 2) continue;
    const sures = l.filter((r) => r.status === "verified" && /^(verify:alignement-anime-sama|manuel)/.test(r.note || ""));
    if (!sures.length || sures.length > 1) { sansPreuve.push({ panneau, ids: l.map((r) => Number(r.ani_id)) }); continue; }
    for (const r of l) if (r !== sures[0]) voleuses.push({ ligne: r, proprios: [Number(sures[0].ani_id)] });
  }
  return { voleuses, sansPreuve };
}
