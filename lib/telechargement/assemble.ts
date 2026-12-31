/**
 * Un flux HLS -> un MP4, sans reencoder (31/12/2026).
 *
 * Les paquets d'image et de son sont recopies tels quels : aucune perte, presque pas de
 * calcul. Rien ici ne touche a la page : tourne dans le fil a part (atelier.worker.ts) et
 * dans Node.
 */
import {
  CustomPathedSource, BufferSource, Input, HLS_FORMATS, Output, Mp4OutputFormat, StreamTarget,
  EncodedPacketSink, EncodedVideoPacketSource, EncodedAudioPacketSource,
  type EncodedPacket, type InputVideoTrack, type StreamTargetChunk,
} from "mediabunny";
import { finAvecTexte, lisRepliques } from "./texteMp4";

export type Commande = {
  url: string;
  /** Lu droit chez l'hote : sans Referer, comme le lecteur (sinon certains refusent). */
  direct: boolean;
  /** La langue du son regardee ("fr", "ja"), si le flux en a plusieurs. */
  langue?: string | null;
  sousTitre?: { vtt: string; langue: string; nom: string } | null;
  /** Octets libres, quand le navigateur les compte. */
  place?: number;
  /** Essais : s'arreter a cette seconde. */
  jusqua?: number;
};
export type Bilan = { duree: number; hauteur: number; octets: number; /** Demandes, et bien ecrits. */ sousTitre: boolean };
export type Avance = { part: number; octets: number };

const LANGUES: Record<string, string> = { fra: "fr", fre: "fr", jpn: "ja", eng: "en", deu: "de", ger: "de", spa: "es", ita: "it", por: "pt" };
const court = (l?: string | null) => (l ? LANGUES[l.toLowerCase()] ?? l.toLowerCase().split("-")[0] : "");
const TROIS: Record<string, string> = { fr: "fra", ja: "jpn", en: "eng", de: "deu", es: "spa", it: "ita", pt: "por", ar: "ara", ru: "rus" };
const trois = (l?: string | null) => TROIS[court(l)] ?? (/^[a-z]{3}$/.test(l || "") ? l! : "und");

/** Megaplay bride chaque connexion : plusieurs morceaux a la fois, sinon c'est plus lent que l'episode. */
const EN_AVANCE = 4;
const ESSAIS = 3;
const MUET_MS = 45_000;

function reserve(direct: boolean, signal: AbortSignal) {
  const listes = new Map<string, { liste: string[]; i: number }>();
  const pris = new Map<string, Promise<Uint8Array>>();
  /** Listes, en-tetes, cles : petits, et redemandes a chaque morceau. */
  const petits = new Map<string, Promise<Uint8Array>>();

  const unEssai = async (url: string): Promise<Uint8Array> => {
    /* Une connexion muette ne se termine jamais seule : on compte depuis le dernier octet recu. */
    const c = new AbortController();
    const stop = () => c.abort(signal.reason);
    signal.addEventListener("abort", stop, { once: true });
    let garde = setTimeout(() => c.abort(), MUET_MS);
    try {
      const r = await fetch(url, { credentials: "omit", signal: c.signal, ...(direct ? { referrerPolicy: "no-referrer" as const } : {}) });
      if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
      const bouts: Uint8Array[] = [];
      let n = 0;
      for (const l = r.body.getReader(); ; ) {
        const { done, value } = await l.read();
        if (done) break;
        clearTimeout(garde);
        garde = setTimeout(() => c.abort(), MUET_MS);
        bouts.push(value);
        n += value.length;
      }
      // Coupe en route : un morceau court ferait un trou dans le film. Compresse, la taille annoncee est une autre.
      const attendu = r.headers.get("content-encoding") ? 0 : Number(r.headers.get("content-length"));
      if (!n || (attendu && n < attendu)) throw new Error("morceau incomplet");
      const tout = new Uint8Array(n);
      let o = 0;
      for (const b of bouts) tout.set(b, o), (o += b.length);
      return tout;
    } finally {
      clearTimeout(garde);
      signal.removeEventListener("abort", stop);
    }
  };
  const charge = async (url: string) => {
    for (let k = 1; ; k++) {
      signal.throwIfAborted();
      try {
        return await unEssai(url);
      } catch (e) {
        signal.throwIfAborted();
        if (k >= ESSAIS) throw e;
        await new Promise((r) => setTimeout(r, 1000 * k * k));
      }
    }
  };
  const demande = (url: string) => {
    let p = pris.get(url);
    if (!p) {
      p = charge(url);
      p.catch(() => {}); // l'erreur se lit quand on en a besoin
      pris.set(url, p);
    }
    return p;
  };

  return async (chemin: string) => {
    /* `nx` : la lecture anticipee du Worker. On prend deja de l'avance, elle doublerait tout. */
    const net = (u: string) => u.replace(/&nx=[^&]*/g, "");
    const url = net(chemin);
    const place = listes.get(url);
    if (place) {
      place.i = place.liste.indexOf(url);
      for (const u of place.liste.slice(place.i, place.i + EN_AVANCE)) demande(u);
      // Deux derriere : la lecture chevauche deux morceaux.
      for (const u of place.liste.slice(0, Math.max(0, place.i - 2))) pris.delete(u);
      return new BufferSource(await demande(url));
    }
    let p = petits.get(url);
    if (!p) petits.set(url, (p = charge(url)));
    const corps = await p;
    if (corps[0] === 0x23 /* # */) {
      const texte = new TextDecoder().decode(corps);
      if (/#EXT-X-BYTERANGE/.test(texte)) throw new Error("byterange");
      if (/#EXTINF/.test(texte)) {
        if (!/#EXT-X-ENDLIST/.test(texte)) throw new Error("episode en direct");
        const liste = texte.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#")).map((l) => net(new URL(l, url).href));
        const suite = { liste, i: 0 };
        for (const u of liste) listes.set(u, suite);
      }
    }
    return new BufferSource(corps);
  };
}

/** La plus haute image, puis le meilleur debit. */
async function meilleure(pistes: InputVideoTrack[]): Promise<InputVideoTrack | null> {
  let choix: InputVideoTrack | null = null, note = -1;
  for (const p of pistes) {
    if (await p.hasOnlyKeyPackets()) continue; // vignettes
    const n = (await p.getDisplayHeight()) * 1e10 + ((await p.getBitrate()) || 0);
    if (n > note) [choix, note] = [p, n];
  }
  return choix;
}

export async function assemble(c: Commande, sortie: WritableStream<StreamTargetChunk>, signal: AbortSignal, surAvance: (a: Avance) => void): Promise<Bilan> {
  const lis = reserve(c.direct, signal);
  const entree = new Input({
    source: new CustomPathedSource(c.url, (r) => lis(r.path)),
    formats: HLS_FORMATS,
    formatOptions: { hls: { offsetTimestampsByDateTime: false } },
  });
  let octets = 0;
  /* Le film passe par nous pour finir : la piste de texte s'ecrit apres lui (texteMp4.ts). */
  const plume = sortie.getWriter();
  let moov: { b: Uint8Array; place: number } | null = null;
  const cible = new StreamTarget(new WritableStream<StreamTargetChunk>({ write: (m) => plume.write(m) }), { chunked: true, chunkSize: 4 * 2 ** 20 });
  cible.on("write", ({ end }) => { octets = Math.max(octets, end); });
  const film = new Output({ format: new Mp4OutputFormat({ fastStart: false, onMoov: (b, place) => { moov = { b: b.slice(), place }; } }), target: cible });
  try {
    const image = await meilleure(await entree.getVideoTracks());
    if (!image) throw new Error("pas d'image");
    const sons = await image.getPairableAudioTracks();
    let son = sons[0] ? (await image.getPrimaryPairableAudioTrack()) ?? sons[0] : null;
    if (c.langue && sons.length > 1)
      for (const s of sons) if (court(await s.getLanguageCode()) === court(c.langue)) { son = s; break; }

    const [codecI, codecS] = [await image.getCodec(), son && (await son.getCodec())];
    if (!codecI || (son && !codecS)) throw new Error("format inconnu");
    const versI = new EncodedVideoPacketSource(codecI);
    const versS = son && new EncodedAudioPacketSource(codecS!);
    film.addVideoTrack(versI);
    if (versS) film.addAudioTrack(versS, { languageCode: trois(c.langue || (await son!.getLanguageCode())) });

    const [cfgI, cfgS, annoncee] = [await image.getDecoderConfig(), son && (await son.getDecoderConfig()), await image.getDurationFromMetadata()];
    const duree = Math.min(annoncee || Infinity, c.jusqua ?? Infinity);
    const debit = (await image.getAverageBitrate()) || ((await image.getBitrate()) || 0) * 0.6;
    if (c.place != null && Number.isFinite(duree) && (debit / 8) * duree > c.place) throw new DOMException("pas assez de place", "QuotaExceededError");
    /* Un MP4 commence a 0 : si un son part un poil avant, TOUT se decale ensemble. */
    const debut = Math.min(0, await image.getFirstTimestamp(), son ? await son.getFirstTimestamp() : 0);
    await film.start();

    const suiteI = new EncodedPacketSink(image).packets(), suiteS = son && new EncodedPacketSink(son).packets();
    const cale = (p: EncodedPacket) => (debut ? p.clone({ timestamp: p.timestamp - debut }) : p);
    const suivant = async (s: typeof suiteS) => {
      signal.throwIfAborted();
      const r = s && (await s.next());
      return !r || r.done || (c.jusqua != null && r.value.timestamp >= c.jusqua) ? null : r.value;
    };
    let [a, b] = await Promise.all([suivant(suiteI), suivant(suiteS)]);
    let premierI = true, premierS = true, vu = 0, dit = 0;
    while (a || b) {
      if (a && (!b || a.timestamp <= b.timestamp)) {
        await versI.add(cale(a), premierI ? { decoderConfig: cfgI ?? undefined } : undefined);
        premierI = false;
        vu = Math.max(vu, a.timestamp + a.duration);
        a = await suivant(suiteI);
      } else {
        await versS!.add(cale(b!), premierS ? { decoderConfig: cfgS ?? undefined } : undefined);
        premierS = false;
        b = await suivant(suiteS);
      }
      if (vu - dit >= 2) { dit = vu; surAvance({ part: Number.isFinite(duree) ? Math.min(1, vu / duree) : 0, octets }); }
    }
    // Une fin qui manque ne passe pas pour un episode complet.
    if (Number.isFinite(duree) && vu < duree - 15) throw new Error(`film coupe a ${Math.round(vu)} s sur ${Math.round(duree)}`);
    versI.close();
    versS?.close();
    await film.finalize();
    const hauteur = await image.getDisplayHeight();
    const m = moov as { b: Uint8Array; place: number } | null;
    const fin = c.sousTitre && m
      ? finAvecTexte(m.b, m.place, lisRepliques(c.sousTitre.vtt), { decalage: -debut, langue: trois(c.sousTitre.langue), titre: c.sousTitre.nom, largeur: await image.getDisplayWidth(), hauteur })
      : null;
    if (fin) {
      await plume.write({ type: "write", data: fin as StreamTargetChunk["data"], position: m!.place });
      octets = m!.place + fin.length;
    }
    signal.throwIfAborted();
    await plume.close();
    return { duree: vu, hauteur, octets, sousTitre: !!fin };
  } catch (e) {
    await film.cancel().catch(() => {});
    await plume.abort(e).catch(() => {});
    throw e;
  } finally {
    entree.dispose();
  }
}
