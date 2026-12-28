#!/usr/bin/env node
/**
 * La liste du lot OP/ED (catalogue.json de la branche `oped-data`), refaite sans
 * rien perdre. Figee du 02 au 28/12/2026, elle n'avait ni les nouveaux episodes,
 * ni les nouveaux animes, ni ~2 200 titres anizone.
 *
 *   node tools/oped/fusionne-liste.mjs --ancienne=A.json --nouvelle=N.json --out=C.json
 *
 * - une fiche absente de la nouvelle liste garde l'ancienne (ses resultats restent bons) ;
 * - une fiche a numerotation decalee posee a la main (renumerotation.json : Fairy
 *   Tail 176-277) garde ses saisons ;
 * - une saison ne raccourcit jamais : une panne d'AniList ou d'une copie rendrait
 *   des episodes deja faits « hors liste ».
 * - `cles_depuis` (par saison) : la date ou un lecteur a recu son adresse. Le lot ne
 *   revient jamais sur une absence ; celles notees AVANT cette date ne valent rien
 *   (lot.py, `reste`) — sans quoi anizone resterait « absent » de tout l'ancien.
 * Refus (code 2) si la nouvelle liste a moins de 95 % des fiches de l'ancienne.
 */
import fs from "node:fs";
import { pathToFileURL } from "node:url";

const decalee = (e) => e.seasons.some((s) => s.ep_start !== 1 && s.as_base == null);
const cle = (s) => `${s.lang}:${s.ep_start}`;

/** L'adresse de chaque lecteur qui en demande une (cf. lot.keys_of). */
const cles = (e, s) => ({
  anizone: s.anizone || e.anizone || null,
  frembed: s.frembed || null,
  "vidmoly-va": s.exige?.["vidmoly-va"] || s.va_slug || e.va_slug || null,
  ansembed: s.exige?.ansembed || [s.slug || e.slug].find((x) => x && x !== "-") || null,
});

export function fusionne(ancienne, nouvelle, maintenant = new Date().toISOString().slice(0, 19)) {
  const n = { avant: ancienne.length, ajoutees: 0, gardees: 0, allongees: 0, anizone: 0, episodes: 0, episodesAvant: 0 };
  const compte = (l) => l.reduce((a, e) => a + e.seasons.reduce((b, s) => b + (s.episodes?.length ?? s.ep_end - s.ep_start + 1), 0), 0);
  const neuves = new Map(nouvelle.map((e) => [e.mal_id, e]));
  const out = [];
  for (const a of ancienne) {
    const b = neuves.get(a.mal_id);
    neuves.delete(a.mal_id);
    if (!b || decalee(a)) { out.push(b ? { ...a, popularity: b.popularity } : a); n.gardees++; continue; }
    // Une fiche qui avait une page anime-sama et n'en a plus : panne de la copie, on garde le slug.
    const e = { ...a, ...b, slug: b.slug === "-" ? a.slug : b.slug, seasons: b.seasons.map((s) => ({ ...s })) };
    const vues = new Map(e.seasons.map((s) => [cle(s), s]));
    for (const s of a.seasons) {
      const t = vues.get(cle(s));
      if (!t) {
        // Une saison d'avant, sauf si une nouvelle couvre deja ses episodes.
        if (!e.seasons.some((x) => x.lang === s.lang && x.ep_start <= s.ep_end && s.ep_start <= x.ep_end)) e.seasons.push(s);
        continue;
      }
      if (t.ep_end > s.ep_end) n.allongees++;
      else t.ep_end = s.ep_end;
      for (const k of ["va_slug", "frembed", "slug"]) if (t[k] == null && s[k] != null) t[k] = s[k];
    }
    if (e.anizone && !a.anizone) n.anizone++;
    for (const s of e.seasons) {
      const s0 = a.seasons.find((x) => cle(x) === cle(s));
      if (!s0) continue; // saison neuve : aucun resultat, donc aucune absence a rouvrir
      const depuis = { ...s0.cles_depuis }, avant = cles(a, s0), apres = cles(e, s);
      for (const h of Object.keys(apres)) if (apres[h] && apres[h] !== avant[h]) { depuis[h] = maintenant; n.rouverts = (n.rouverts || 0) + 1; }
      if (Object.keys(depuis).length) s.cles_depuis = depuis;
    }
    out.push(e);
  }
  for (const e of neuves.values()) { out.push(e); n.ajoutees++; if (e.anizone) n.anizone++; }
  out.sort((x, y) => (y.popularity || 0) - (x.popularity || 0));
  n.apres = out.length; n.episodesAvant = compte(ancienne); n.episodes = compte(out);
  return { liste: out, n };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, "").split("=")));
  const lis = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
  const ancienne = lis(args.ancienne), nouvelle = lis(args.nouvelle);
  if (nouvelle.length < 0.95 * ancienne.length) {
    console.error(`REFUS : ${nouvelle.length} fiches contre ${ancienne.length} — export incomplet, liste inchangee`);
    process.exit(2);
  }
  const { liste, n } = fusionne(ancienne, nouvelle);
  fs.writeFileSync(args.out, JSON.stringify(liste));
  console.log(`liste du lot : ${JSON.stringify(n)}`);
}
