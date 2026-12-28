/**
 * LA CARTE DES LECTEURS d'un episode (12/12/2026) : qui l'a, et a quelle
 * adresse, d'apres nos COPIES (as_panneau, va_page, anizone_ep) — sans
 * interroger aucun hote.
 *
 * Pourquoi. Le choix du lecteur ne s'appuyait que sur `ep_hosts`, rempli par les
 * visiteurs : 34 episodes connus sur tout le site. Partout ailleurs la page
 * ouvrait un lecteur au hasard, le regardait echouer, en essayait un autre. Les
 * copies nocturnes, elles, connaissaient deja la reponse (ep 1 du top 100 :
 * 100/100) et personne ne les lisait a ce moment-la.
 *
 * Quatre degres, du plus sur au moins sur :
 *   ok       — correspondance `verified` et lien controle vivant ;
 *   probable — le lien existe mais la copie ne l'a pas controle (25 bons sur 27
 *              a la mesure), ou le titre est au catalogue frembed : sert a
 *              CHOISIR, jamais a allumer un chip, et seulement dans une langue
 *              ou aucun lecteur n'est sur ;
 *   absent   — lien prouve mort. Rien d'autre : `broken` et `absent` de
 *              player_map se trompent (animes 59 et 80) ;
 *   (rien)   — inconnu, la page sonde comme avant.
 *
 * `sources` : la reponse que /api/v2/source rendrait, seulement quand elle est
 * STABLE (page d'embed, fichier anizone : aucun jeton) et que le resolveur ne
 * rejugerait pas la correspondance (`sure`). Marquee `carte: true` : le
 * navigateur redemande /source si elle ne joue pas.
 *
 * Un aller-retour Turso (batch), que des cles primaires : ~10-20 lignes lues.
 */
import { ANIZONE_SERVERS, chipAnizone } from "@/lib/anizone/resolve";
import { getEpisodeParts } from "@/lib/multipartEpisodes";
import { carteFraiche, DISPO_VERSION, dispoKey, parseDispo, type Dispo } from "@/lib/watch/dispo";
import { waitUntil } from "@/lib/http/waitUntil";
import { chrono } from "@/lib/http/withTiming";
import { redis } from "@/lib/redis";
import SERVERS from "@/lib/servers";
import { getAsLien } from "./asLien";
import { NOTE_SUITE, lotAvecSuite } from "./asSuiteSchema";
import { ABSENT_TRUST_S } from "./epHosts";
import { FREMBED_RETIRES, frembedPeutAvoir } from "./frembedCatalog";
import { FREMBED_EP_FRAIS_S, SQL_FREMBED_EP } from "./frembedEp";
import { frembedCarriesAudio } from "@/lib/watch/frembedAudio";
import { getTursoClient } from "./turso";

/** Anime-sama : pistes VF multiples, la copie `vf` n'est pas forcement la bonne
    (VF_PISTE_PREFEREE dans pages/api/v2/source). */
const SLUGS_MULTIPISTES = new Set(["one-piece"]);

/* CAST : le client Turso envoie les nombres en REELS, et `'…' || 37.0` cherche la
   cle "37.0" — introuvable, sans erreur. */
/* `+` et CROSS JOIN : sans eux SQLite part de l'index (source, status) et lit
   9 222 lignes par appel au lieu de ~5 (mesure, query-cost.mjs). */
const SQL_AS = `
SELECT p.lang, p.ep_offset off, p.note, p.season_dir dir, a.slug, a.anilist_fiche fiche, a.nb_ep,
       json_extract(a.liens, '$."' || (CAST(? AS INTEGER) + p.ep_offset) || '"') l
  FROM player_map p CROSS JOIN as_panneau a ON a.slug = p.slug AND a.dossier = p.season_dir AND a.langue = p.lang
 WHERE p.ani_id = ? AND +p.source = 'animesama' AND +p.status = 'verified'`;
/* Un anime coupe en plusieurs dossiers (as_suite, lib/db/asSuiteSchema.js) : le
   morceau qui porte cet episode. Il passe avant la ligne de player_map. */
const SQL_AS_SUITE = `
SELECT s.lang, s.decalage off, '${NOTE_SUITE}' note, s.dossier dir, a.slug, a.anilist_fiche fiche, a.nb_ep,
       json_extract(a.liens, '$."' || (CAST(? AS INTEGER) + s.decalage) || '"') l
  FROM as_suite s CROSS JOIN as_panneau a ON a.slug = s.slug AND a.dossier = s.dossier AND a.langue = s.lang
 WHERE s.ani_id = ? AND ? BETWEEN s.debut AND COALESCE(s.fin, 99999)`;
const SQL_AS_SUITE_LIEN = `
SELECT l.n, l.u
  FROM as_suite s CROSS JOIN as_panneau a ON a.slug = s.slug AND a.dossier = s.dossier AND a.langue = s.lang
  CROSS JOIN json_each(json_extract(a.liens, '$."' || (CAST(? AS INTEGER) + s.decalage) || '"')) j
  CROSS JOIN as_lien l ON l.n = CAST(substr(json_extract(j.value, '$[0]'), instr(json_extract(j.value, '$[0]'), '/aslien/') + 8) AS INTEGER)
 WHERE s.ani_id = ? AND ? BETWEEN s.debut AND COALESCE(s.fin, 99999)
   AND json_extract(j.value, '$[1]') LIKE 'inconnu%'`;
/** Les morceaux remplacent la ligne de player_map de leur langue. */
const avecSuite = (pm: any[], suite: any[]) => [...pm.filter((r) => !suite.some((s) => s.lang === r.lang)), ...suite];
const SQL_VA = `
SELECT p.lang, p.ep_offset off, p.note, v.slug,
       json_extract(v.episodes, '$."' || (CAST(? AS INTEGER) + p.ep_offset) || '"') l
  FROM player_map p CROSS JOIN va_page v ON v.slug = p.slug
 WHERE p.ani_id = ? AND +p.source = 'voiranime' AND +p.status = 'verified'`;
const SQL_AZ = `
SELECT data, checked_at FROM anizone_ep
 WHERE slug = (SELECT slug FROM anizone_map WHERE ani_id = ?) AND ep = ?`;
/* La fiche anime-sama de ce titre est copiee en entier (toutes ses langues) : sans
   aucun panneau VF, ansembed VF ne peut que repondre absent. 39 verdicts de
   visiteurs sur 39 le confirment (14/12/2026). */
const SQL_SANS_VF = `
SELECT COUNT(*) n, SUM(a.langue LIKE 'vf%') vf
  FROM player_map p CROSS JOIN as_panneau a ON a.slug = p.slug
 WHERE p.ani_id = ? AND +p.source = 'animesama' AND +p.status = 'verified'`;
/* Les adresses deja apprises (as_lien) des reperes que la copie n'a pas pu
   controler (« inconnu:lien » : Frieren entier depuis le 13/11, 2 496 panneaux
   sur 3 614). Sans elles la carte n'avait pas d'adresse et le clic payait
   /source : 823 ms (Frieren ep. 1, 15/12/2026). Cle primaire de as_lien. */
const SQL_AS_LIEN = `
SELECT l.n, l.u
  FROM player_map p CROSS JOIN as_panneau a ON a.slug = p.slug AND a.dossier = p.season_dir AND a.langue = p.lang
  CROSS JOIN json_each(json_extract(a.liens, '$."' || (CAST(? AS INTEGER) + p.ep_offset) || '"')) j
  CROSS JOIN as_lien l ON l.n = CAST(substr(json_extract(j.value, '$[0]'), instr(json_extract(j.value, '$[0]'), '/aslien/') + 8) AS INTEGER)
 WHERE p.ani_id = ? AND +p.source = 'animesama' AND +p.status = 'verified'
   AND json_extract(j.value, '$[1]') LIKE 'inconnu%'`;
const SQL_FR = `SELECT 1 FROM frembed_catalog WHERE anilist_id = ?`;
const SQL_EH = `SELECT server, ok, ver, checked_at FROM ep_hosts WHERE ani_id = ? AND sub = ? AND ep = ?`;

/* Pas d'`iframe` de repli : une page morte y montrerait le 404 et les pubs de
   l'hote. Si l'extraction rate, /source est redemande (et lui la controle). */
const embed = (u: string) => ({ carte: true, clientExtract: { type: "vidmoly", embedUrl: u } });
/** L'adresse reelle d'un lien de la copie ([repere, etat, vu_ms, adresse]). */
const adresse = (l: any[]): string | undefined =>
  [l[3], l[0]].find((x) => /^https?:\/\/(?:www\.)?ansembed\.net\/embed-/i.test(String(x || "")));
const json = (x: unknown) => {
  try {
    return JSON.parse(String(x));
  } catch {
    return null;
  }
};

/** Les verdicts des copies seules, chacun avec sa date (secondes). */
export function lisCopies(
  aniId: number,
  ep: number,
  lignesAs: any[],
  lignesVa: any[],
  ligneAz: any | null,
  frembed = false,
  sansVf = false,
  lignesFr: any[] = [],
  asLiens: Map<number, string> = new Map(),
  frembedHors = false,
): { verdicts: Map<string, { v: "ok" | "probable" | "absent"; vu: number }>; sources: Record<string, any> } {
  const verdicts = new Map<string, { v: "ok" | "probable" | "absent"; vu: number }>();
  const sources: Record<string, any> = {};

  /* Hors de la liste de frembed (sa liste publique + nos sondes de nuit) : la
     route /source repond « absent » sans meme demander a frembed
     (frembedPeutAvoir, `hard`). La carte le dit aussi (18/12/2026) : la page
     n'essaie plus un lecteur qui ne peut pas repondre, et la veille cesse
     d'ecrire un « absent » par episode du catalogue (~100 000 lignes par jour,
     99,6 % des verdicts frembed). vu 0 : un « ok » vu par un visiteur gagne. */
  if (frembedHors) for (const id of ["frembed", "frembed-vo"]) verdicts.set(id, { v: "absent", vu: 0 });

  /* Sans lui, une VO que frembed seul possede cederait la place a une VF sure. */
  if (!FREMBED_RETIRES.has(aniId)) {
    if (frembed) for (const id of ["frembed", "frembed-vo"]) verdicts.set(id, { v: "probable", vu: 0 });
    /* La reponse /source d'il y a moins de 2 jours (lib/db/frembedEp) : adresse
       sans jeton, le clic s'epargne /source (~750 ms). Preuve suffisante a elle
       seule : un titre que /source sert par les sondes n'est pas forcement dans
       frembed_catalog (Frieren, 15/12/2026). */
    for (const r of lignesFr) {
      const id = String(r.server);
      const d = json(r.data);
      if (!/^frembed(-vo)?$/.test(id) || !d?.streams?.length) continue;
      /* La ligne peut dater d'avant une correction de langue, ou venir de la
         prod : une VOSTFR rangee en VF ne passe pas (Ragna Crimson, 19/12/2026).
         Cote VF seulement : l'etiquette n'est pas gardee dans la ligne, et sans
         elle ~120 titres VO a piste muette seraient rejetes a tort. */
      const master = d.streams[0].manifestes?.[d.streams[0].url];
      if (id === "frembed" && master && !frembedCarriesAudio(master, "", "fr")) continue;
      verdicts.set(id, { v: "ok", vu: Number(r.checked_at) || 0 });
      sources[id] = { ...d, carte: true };
    }
  }

  /* vu 0 : le moindre « je l'ai vu » d'un visiteur l'emporte. */
  if (sansVf) verdicts.set("animesama-ansembed", { v: "absent", vu: 0 });

  for (const r of lignesAs) {
    const id = r.lang === "vf" ? "animesama-ansembed" : "animesama-ansembed-vo";
    const dir = String(r.dir || "");
    // Hors-serie, recapitulatif… : le resolveur les ecarte (isSideStoryDir).
    const prouvee = /^(verify:alignement-anime-sama|manuel)/.test(String(r.note || ""));
    if (!prouvee && !/^(saison\d+|film|oav)$/i.test(dir)) continue;
    if (r.lang === "vf" && SLUGS_MULTIPISTES.has(String(r.slug))) continue;
    const liens: any[] = json(r.l) || [];
    const bons = liens.filter((l) => /ansembed\./i.test(String(l?.[0])));
    if (!bons.length) continue;
    /* Adresse directe seulement si la garde de saison du resolveur ne rejugerait
       pas la ligne, ou si la fiche anime-sama affiche CET id AniList. */
    const sure =
      prouvee ||
      (Number(r.fiche) === aniId && /^saison1$/i.test(dir) && !Number(r.off));
    const suite = Number(r.nb_ep) > ep + Number(r.off) ? { nextAired: true } : null;
    const vivant = bons.find((l) => l[1] === "vivant");
    if (!vivant) {
      if (bons.every((l) => l[1] === "mort"))
        verdicts.set(id, { v: "absent", vu: Math.max(...bons.map((l) => Number(l[2]) || 0)) / 1000 });
      // Un reencodage chez l'hote (« Video Processing », 503) ne se lit pas.
      else if (!bons.every((l) => /^(traitement|inconnu:503|mort)$/.test(String(l[1])))) {
        verdicts.set(id, { v: "probable", vu: 0 });
        /* Repere non controle dont l'adresse est deja apprise (as_lien) : comme
           lienAnsembedCopie cote /source. Si elle ne rend rien, /source une fois. */
        const appris = bons
          .filter((l) => String(l[1]).startsWith("inconnu"))
          .map((l) => asLiens.get(Number(/\/aslien\/(\d+)/.exec(String(l[0]))?.[1])))
          .find((u) => /^https?:\/\/(?:www\.)?ansembed\.net\/embed-/i.test(String(u || "")));
        if (sure && appris) sources[id] = { ...embed(appris), ...suite };
      }
      continue;
    }
    verdicts.set(id, { v: "ok", vu: (Number(vivant[2]) || 0) / 1000 });
    const u = adresse(vivant);
    if (sure && u) sources[id] = { ...embed(u), ...suite };
  }

  for (const r of lignesVa) {
    const id = r.lang === "vf" ? "voiranime-vidmoly" : "voiranime-vidmoly-vo";
    if (getEpisodeParts(aniId, "voiranime", r.lang, ep)) continue;
    /* Sans alignement constate ni decalage ecrit, le resolveur RECALCULE le
       decalage (voiranimeChainOffset) : l'episode lu ici peut n'etre pas le bon. */
    const sure = /^(verify:alignement-voir-anime|manuel)/.test(String(r.note || "")) || Number(r.off) > 0;
    const l = json(r.l);
    if (!l?.[1]) continue;
    if (!sure) verdicts.set(id, { v: "probable", vu: 0 });
    else if (l[2] === "mort") verdicts.set(id, { v: "absent", vu: (Number(l[3]) || 0) / 1000 });
    else if (l[2] === "vivant") {
      verdicts.set(id, { v: "ok", vu: (Number(l[3]) || 0) / 1000 });
      sources[id] = embed(String(l[1]));
    } else verdicts.set(id, { v: "probable", vu: 0 });
  }

  const az = ligneAz ? json(ligneAz.data) : null;
  if (az?.src && Array.isArray(az.son)) {
    for (const id of Object.keys(ANIZONE_SERVERS)) {
      const r: any = chipAnizone(id, az);
      if (!r?.data) continue; // piste absente : le resolveur le dira, on ne date pas une piste
      verdicts.set(id, { v: "ok", vu: Number(ligneAz.checked_at) || 0 });
      sources[id] = { ...r.data, carte: true };
    }
  }
  return { verdicts, sources };
}

/** Copies + verdicts des visiteurs. Le plus RECENT gagne : une copie anizone
    arrivee apres une sonde efface la fausse absence que la sonde avait laissee. */
export function fusionne(
  copies: ReturnType<typeof lisCopies>,
  lignesEh: any[],
  maintenant = Math.floor(Date.now() / 1000),
): Dispo {
  const ok = new Set<string>();
  const absent = new Set<string>();
  const probable = new Set<string>();
  const sources = { ...copies.sources };
  for (const [id, c] of Array.from(copies.verdicts)) (c.v === "ok" ? ok : c.v === "absent" ? absent : probable).add(id);
  for (const r of lignesEh) {
    const id = String(r.server);
    const vu = Number(r.checked_at) || 0;
    const copie = copies.verdicts.get(id);
    if (copie && copie.v !== "probable" && copie.vu > vu) continue;
    if (Number(r.ok) === 1) {
      ok.add(id);
      absent.delete(id);
      probable.delete(id);
    } else if (r.ver === DISPO_VERSION && maintenant - vu < ABSENT_TRUST_S) {
      absent.add(id);
      ok.delete(id);
      probable.delete(id);
      delete sources[id];
    }
  }
  /* Un lecteur sur passe devant un probable de la MEME langue, meme mieux classe :
     un lien jamais controle ouvert d'abord coutait 2 s de plus qu'un voir-anime
     dont l'adresse etait deja la (14227, 12/12/2026).
     Sauf frembed : au catalogue il repond (12 episodes VO sur 14) et vite, quand
     un fichier vidmoly peu vu met 3 a 5 s a sortir du CDN (20596, 116742). */
  const langue = (id: string) => (SERVERS as any[]).find((s) => s.id === id)?.lang;
  const sures = new Set(Array.from(ok).map(langue));
  for (const id of Array.from(probable)) if (!id.startsWith("frembed") && sures.has(langue(id))) probable.delete(id);
  return {
    ok: Array.from(ok),
    absent: Array.from(absent),
    ...(probable.size ? { probable: Array.from(probable) } : null),
    ...(Object.keys(sources).length ? { sources } : null),
    carte: Date.now(),
  };
}

/**
 * Le lien ansembed d'un episode, lu dans la copie (une ligne, cle primaire) :
 * `num` est le numero DANS le panneau, decalage compris. null = demander a
 * anime-sama comme avant.
 */
export async function lienAnsembedCopie(
  slug: string,
  dossier: string,
  langue: string,
  num: number,
): Promise<{ url: string; nextAired: boolean } | null> {
  const db = getTursoClient();
  if (!db || (langue === "vf" && SLUGS_MULTIPISTES.has(slug))) return null;
  try {
    const r = await db.execute({
      sql: `SELECT nb_ep, json_extract(liens, '$."' || CAST(? AS INTEGER) || '"') l FROM as_panneau WHERE slug = ? AND dossier = ? AND langue = ?`,
      args: [num, slug, dossier, langue],
    });
    const liens = (json(r.rows[0]?.l) || []) as any[];
    const nextAired = Number(r.rows[0]?.nb_ep) > num;
    const l = liens.find((x) => x?.[1] === "vivant" && adresse(x));
    if (l) return { url: adresse(l)!, nextAired };
    /* Phase 3 du plan lecture rapide (15/12/2026) : un repere que la copie n'a
       pas pu controler (« inconnu:lien », Frieren entier depuis le 13/11) mais
       dont l'adresse est deja apprise dans as_lien. Sans ca, panneau + lien.php
       par le Worker : 560 ms. L'appelant la controle (HEAD) comme une vivante ;
       un repere « mort » n'est jamais repris. */
    for (const x of liens) {
      const n = Number(/\/aslien\/(\d+)/.exec(String(x?.[0] || ""))?.[1]);
      if (!n || !String(x?.[1] || "").startsWith("inconnu")) continue;
      const g = await getAsLien(n);
      if (g && /^https?:\/\/(?:www\.)?ansembed\.net\/embed-/i.test(g.u)) return { url: g.u, nextAired };
    }
    return null;
  } catch {
    return null;
  }
}

/** La carte lue en base, ou null (base muette : ne rien retenir). */
export async function construisCarte(aniId: number, ep: number, sub: string): Promise<Dispo | null> {
  const db = getTursoClient();
  if (!db || !Number.isInteger(aniId) || !Number.isInteger(ep)) return null;
  try {
    /* Liste en memoire (10 min par instance) : en parallele du batch, pas en plus. */
    const horsP = frembedPeutAvoir(aniId).then((p) => !p, () => false);
    const [as, va, az, eh, fr, svf, fre, asl, ass, assl] = await lotAvecSuite(
      db,
      [
        { sql: SQL_AS, args: [ep, aniId] },
        { sql: SQL_VA, args: [ep, aniId] },
        { sql: SQL_AZ, args: [aniId, ep] },
        { sql: SQL_EH, args: [aniId, sub === "dub" ? "dub" : "sub", ep] },
        { sql: SQL_FR, args: [aniId] },
        { sql: SQL_SANS_VF, args: [aniId] },
        { sql: SQL_FREMBED_EP, args: [aniId, ep, Math.floor(Date.now() / 1000) - FREMBED_EP_FRAIS_S] },
        { sql: SQL_AS_LIEN, args: [ep, aniId] },
      ],
      [{ sql: SQL_AS_SUITE, args: [ep, aniId, ep] }, { sql: SQL_AS_SUITE_LIEN, args: [ep, aniId, ep] }],
    );
    const sansVf = Number(svf.rows[0]?.n) > 0 && !Number(svf.rows[0]?.vf);
    const asLiens = new Map([...asl.rows, ...assl.rows].map((x: any) => [Number(x.n), String(x.u)]));
    return fusionne(
      lisCopies(aniId, ep, avecSuite(as.rows as any[], ass.rows as any[]), va.rows as any[], az.rows[0] ?? null, fr.rows.length > 0, sansVf, fre.rows as any[], asLiens, await horsP),
      eh.rows as any[],
    );
  } catch (e: any) {
    console.warn("[carte-lecteurs]", e?.message);
    return null;
  }
}

/**
 * Ce que disent les COPIES seules pour un episode, sans les verdicts d'ep_hosts
 * (memes requetes que construisCarte). Pour l'audit des sondes
 * (tools/sondes/audit.mts) : comparer copie et sonde. Le site ne l'appelle pas.
 */
export async function copiesSeules(aniId: number, ep: number): Promise<Map<string, { v: "ok" | "probable" | "absent"; vu: number }> | null> {
  const db = getTursoClient();
  if (!db) return null;
  const [as, va, az, fr, svf, fre, asl, ass, assl] = await lotAvecSuite(
      db,
      [
      { sql: SQL_AS, args: [ep, aniId] },
      { sql: SQL_VA, args: [ep, aniId] },
      { sql: SQL_AZ, args: [aniId, ep] },
      { sql: SQL_FR, args: [aniId] },
      { sql: SQL_SANS_VF, args: [aniId] },
      { sql: SQL_FREMBED_EP, args: [aniId, ep, Math.floor(Date.now() / 1000) - FREMBED_EP_FRAIS_S] },
      { sql: SQL_AS_LIEN, args: [ep, aniId] },
    ],
      [{ sql: SQL_AS_SUITE, args: [ep, aniId, ep] }, { sql: SQL_AS_SUITE_LIEN, args: [ep, aniId, ep] }],
    );
  const sansVf = Number(svf.rows[0]?.n) > 0 && !Number(svf.rows[0]?.vf);
  const asLiens = new Map([...asl.rows, ...assl.rows].map((x: any) => [Number(x.n), String(x.u)]));
  return lisCopies(aniId, ep, avecSuite(as.rows as any[], ass.rows as any[]), va.rows as any[], az.rows[0] ?? null, fr.rows.length > 0, sansVf, fre.rows as any[], asLiens).verdicts;
}

const TTL_S = 18 * 60 * 60;

/**
 * Une adresse apprise APRES que la carte est entree dans Redis (frembed : la
 * carte est lue au survol, /source repond ensuite) : on l'y ajoute, sinon elle
 * attendrait la relecture de la carte (6 h). Deux commandes Redis, seulement
 * quand la ligne de la base a change. Ne leve jamais.
 */
export async function ajouteSourceCarte(aniId: number, ep: number, server: string, data: any): Promise<void> {
  if (!redis || !data) return;
  const cle = dispoKey(aniId, ep, "sub");
  try {
    const d = parseDispo(await redis.get(cle));
    if (!d.carte) return; // pas de carte en cache : la prochaine lecture de la base la verra
    d.sources = { ...d.sources, [server]: { ...data, carte: true } };
    if (!d.ok.includes(server)) d.ok.push(server);
    d.absent = d.absent.filter((x) => x !== server);
    if (d.probable) d.probable = d.probable.filter((x) => x !== server);
    await redis.set(cle, JSON.stringify(d), "EX", TTL_S);
  } catch {
    /* la carte reste telle quelle */
  }
}

/**
 * L'instantane complet d'un episode : Redis s'il porte une carte de moins de
 * CARTE_TTL_MS (30 min sans aucune adresse), sinon la base (et Redis est rempli apres la reponse).
 * `brut` : la valeur Redis si l'appelant l'a deja lue. Ne leve jamais.
 */
export async function lisInstantane(aniId: number, ep: number, sub: string, brut?: string | null): Promise<Dispo> {
  const cle = dispoKey(aniId, ep, sub);
  const raw = brut !== undefined ? brut : redis ? await chrono("redis", redis.get(cle).catch(() => null)) : null;
  const d = parseDispo(raw);
  if (carteFraiche(d)) return d;
  const carte = await chrono("carte", construisCarte(aniId, ep, sub));
  if (!carte) return d;
  /* Un verdict publie a l'instant peut n'etre encore que dans Redis. */
  if (!d.carte) for (const id of d.ok) if (!carte.ok.includes(id) && !carte.absent.includes(id)) carte.ok.push(id);
  if (redis && (carte.ok.length || carte.absent.length || carte.probable?.length))
    waitUntil(redis.set(cle, JSON.stringify(carte), "EX", TTL_S).catch(() => {}));
  return carte;
}
