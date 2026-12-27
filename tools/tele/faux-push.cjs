/** Charge dans le serveur d'un banc : les envois vers Google s'ecrivent dans FAUX_PUSH, rien ne sort. */
const https = require("node:https");
const { appendFileSync } = require("node:fs");
const { EventEmitter } = require("node:events");
const vrai = https.request;
https.request = function (o, f) {
  if (!/fcm\.googleapis\.com$/.test(o?.hostname ?? "")) return vrai.apply(this, arguments);
  appendFileSync(process.env.FAUX_PUSH, JSON.stringify({ chemin: o.path, ttl: String(o.headers?.TTL) }) + "\n");
  const q = new EventEmitter();
  return Object.assign(q, { write() {}, setTimeout() {}, destroy() {}, end() { const r = Object.assign(new EventEmitter(), { statusCode: 201, headers: {}, setEncoding() {} }); f(r); setImmediate(() => r.emit("end")); } });
};
