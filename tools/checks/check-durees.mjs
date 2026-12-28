// Les durees lues dans les pages et manifestes des lecteurs (tools/sondes/duree.mjs).
import assert from "node:assert/strict";
import { cleLien, dureeListe, dureePage, premiereVariante } from "../sondes/duree.mjs";

assert.equal(dureePage(`jwplayer().setup({ file: "x", duration: "1559" })`), 1559.5);
assert.equal(dureePage(`"duration":1560.01,`), 1560.01);
assert.equal(dureePage("This video not found"), null);
assert.equal(dureePage(`duration: "5"`), null, "leurre de 5 s");

const liste = (n, fin = true) => "#EXTM3U\n" + "#EXTINF:10.5,\ns.ts\n".repeat(n) + (fin ? "#EXT-X-ENDLIST" : "");
assert.equal(dureeListe(liste(100)), 1050);
assert.equal(dureeListe(liste(100, false)), null, "liste incomplete ou en direct");
assert.equal(dureeListe("<html>#EXTINF:100 #EXT-X-ENDLIST"), null);

const master = "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\n\nindex-f1-v1-a1.m3u8\n";
assert.equal(premiereVariante(master, "https://cdn.x/a/master.m3u8"), "https://cdn.x/a/index-f1-v1-a1.m3u8");
assert.equal(premiereVariante(liste(2), "https://cdn.x/a.m3u8"), null);

assert.equal(cleLien("https://vidmoly.to/embed-AbC12.html"), "ansembed.net/embed-abc12");
assert.equal(cleLien("https://ansembed.net/embed-abc12.html"), "ansembed.net/embed-abc12");
assert.equal(cleLien("https://voembed.net/embed-abc12.html"), "voembed.net/embed-abc12");
console.log("durees : ok");
