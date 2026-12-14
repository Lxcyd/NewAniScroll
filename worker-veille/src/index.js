/**
 * Lance les tâches GitHub à l'heure (voir wrangler.toml) : `veille` toutes les
 * 10 min, et depuis le 14/12/2026 les copies des lecteurs, que GitHub lançait
 * avec 8 à 16 h de retard. Un à deux appels par
 * déclenchement : quelques millisecondes de CPU, loin de la limite gratuite.
 * Si une tâche tourne encore, GitHub met celle-ci en attente (concurrency du
 * workflow) : jamais deux passages en même temps.
 */
export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(lancer(env, "veille.yml", env.REF));
    for (const [fichier, inputs] of lecteurs(new Date(event.scheduledTime))) {
      ctx.waitUntil(lancer(env, fichier, env.REF_LECTEURS, inputs));
    }
  },
};

/**
 * Les copies des lecteurs dues à ce déclenchement (UTC ; il y en a un par dizaine
 * de minutes). La copie complète la nuit : anime-sama freine notre Worker pendant
 * qu'elle tourne. Anizone toutes les 3 h et pas chaque heure : leur serveur est
 * déjà tombé pendant un remplissage.
 */
export function lecteurs(d) {
  const h = d.getUTCHours();
  const dizaine = Math.floor(d.getUTCMinutes() / 10);
  const dues = [];
  if (h === 3 && dizaine === 1) dues.push(["anime-sama-parite.yml", { sources: "toutes" }]);
  if (h % 2 === 0 && dizaine === 3) dues.push(["anime-sama-parite.yml", { sources: "frais" }]);
  if (h % 3 === 1 && dizaine === 0) dues.push(["anizone-seed.yml", {}]);
  return dues;
}

async function lancer(env, fichier, ref, inputs) {
  const r = await fetch(`https://api.github.com/repos/${env.REPO}/actions/workflows/${fichier}/dispatches`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.GH_TOKEN}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "aniscroll-veille",
    },
    body: JSON.stringify({ ref, inputs }),
  });
  if (r.status !== 204) console.log(`dispatch refusé (${fichier}) : ${r.status} ${(await r.text()).slice(0, 300)}`);
}
