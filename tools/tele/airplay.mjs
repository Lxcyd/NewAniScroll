/**
 * La playlist d'AirPlay : premier horodatage du flux, sous-titres poses dedans, routes du Worker.
 *   (cd worker-tele && npx wrangler dev --port 8799) puis npx tsx tools/tele/airplay.mjs
 * Aucun appareil Apple ici : on verifie le contenu, pas l'Apple TV.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, mkdtempSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
process.env.NEXT_PUBLIC_TELE_BASE = "http://localhost:8799";
const { premierPts, avecSousTitres } = await import("../../lib/tele/airplay.ts");
let ko = 0;
const v = (q, ok, d) => { if (!ok) ko++; console.log(`${ok ? "✓" : "✗"} ${q}${ok ? "" : "  → " + JSON.stringify(d)}`); };
const dir = mkdtempSync(join(tmpdir(), "airplay-"));
execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "testsrc2=s=320x180:r=24:d=8", "-c:v", "libx264", "-g", "48", "-f", "hls", "-hls_time", "2", "-hls_list_size", "0", join(dir, "v.m3u8")]);
const vrai = Number(execFileSync("ffprobe", ["-v", "error", "-select_streams", "v", "-show_entries", "stream=start_time", "-of", "csv=p=0", join(dir, "v0.ts")]).toString().split(/[\s,]/)[0]);
const pts = premierPts(new Uint8Array(readFileSync(join(dir, "v0.ts"))));
v("premier horodatage = celui de ffprobe", Math.abs(pts - vrai) < 0.15, { pts, vrai });
v("pas un flux TS : null", premierPts(new Uint8Array(2000)) === null);
const s = http.createServer((q, r) => {
  if (q.url === "/m.m3u8") return r.end('#EXTM3U\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="fr",URI="a.m3u8"\n#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="old",NAME="x",URI="s.m3u8"\n#EXT-X-STREAM-INF:BANDWIDTH=900000,AUDIO="a",SUBTITLES="old"\nv.m3u8\n');
  r.end(readFileSync(join(dir, q.url.slice(1))));
});
await new Promise((r) => s.listen(0, r));
const b = `http://localhost:${s.address().port}`;
const media = { url: `${b}/m.m3u8`, hls: true, pistes: [{ src: "https://exemple.com/fr.vtt", label: 'Fran"cais', language: "fr" }] };
const adresse = await avecSousTitres(media);
const r = await fetch(adresse);
const t = await r.text();
v("le Worker rend la playlist", r.ok && /mpegurl/.test(r.headers.get("content-type")), r.status);
v("adresses completes", t.includes(`\n${b}/v.m3u8`) && t.includes(`URI="${b}/a.m3u8"`), t);
v("nos sous-titres a la place des siens", (t.match(/TYPE=SUBTITLES/g) || []).length === 1 && t.includes('SUBTITLES="st"') && !t.includes('"old"'), t);
const uri = t.match(/URI="(\/st\.m3u8[^"]+)"/)[1];
const l = await (await fetch(`http://localhost:8799${uri}`)).text();
v("la duree et l'heure du flux suivent", /EXTINF:8,/.test(l) && l.includes(`p=${Math.round(pts * 90000)}`), l);
v("une playlist simple marche aussi", (await (await fetch(await avecSousTitres({ ...media, url: `${b}/v.m3u8` }))).text()).includes(`${b}/v.m3u8`));
v("sans sous-titres : adresse d'origine", (await avecSousTitres({ ...media, pistes: [] })) === media.url);
for (const [q, u] of [["http refuse", "http://exemple.com/x.vtt"], ["adresse abimee refusee", "rien"], ["ce qui n'est pas un sous-titre est refuse", "https://example.com/"]])
  v(q, [400, 415, 502].includes((await fetch(`http://localhost:8799/st.vtt?u=${encodeURIComponent(u)}&p=0`)).status));
v("pas une playlist : refuse", (await fetch(`http://localhost:8799/airplay.m3u8?m=${btoa("<script>")}`)).status === 400);
// Anizone : ses fichiers ne se lisent pas d'ici, tout vient de la playlist deja prete.
const { b64 } = await import("../../lib/tele/adresse.ts");
const prete = `http://localhost:8799/airplay.m3u8?m=${b64('#EXTM3U\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="fr",URI="https://cdn.exemple/a.m3u8"\n#EXT-X-STREAM-INF:BANDWIDTH=9,AUDIO="a"\nhttps://cdn.exemple/v.m3u8\n')}`;
const az = await (await fetch(await avecSousTitres({ ...media, url: prete, natif: true }))).text();
v("anizone : sous-titres cales sans lire la video", az.includes("p%3D133508") || az.includes("p=133508"), az);
v("anizone : ses adresses intactes", az.includes("https://cdn.exemple/v.m3u8") && az.includes('URI="https://cdn.exemple/a.m3u8"'), az);
const { assEnVtt } = await import("../../worker-tele/src/ass.js");
const ass = assEnVtt(`[Script Info]\nPlayResY: 360\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:01:02.50,0:01:04.00,D,,0,0,0,,{\\i1}Un, deux\\Ntrois{\\i0}\nDialogue: 1,0:01:02.50,0:01:04.00,D,,0,0,0,,Un, deux\\Ntrois
Dialogue: 0,0:00:05.00,0:00:06.00,S,,0,0,0,,{\\an8}Panneau & <b>\nDialogue: 0,0:00:07.00,0:00:08.00,S,,0,0,0,,{\\p1}m 0 0 l 1 1\nComment: 0,0:00:09.00,0:00:10.00,S,,0,0,0,,non\n`);
v(".ass converti : ordre, virgules, doublons, dessins", ass === "WEBVTT\n\n00:00:05.000 --> 00:00:06.000 line:10%\nPanneau &amp; &lt;b>\n\n00:01:02.500 --> 00:01:04.000\nUn, deux\ntrois\n", ass);
s.close();
console.log(ko ? `${ko} echec(s)` : "airplay : OK");
process.exit(ko ? 1 : 0);
