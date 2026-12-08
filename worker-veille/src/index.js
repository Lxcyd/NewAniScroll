/**
 * Lance la tâche GitHub `veille` (voir wrangler.toml). Un seul appel par
 * déclenchement : quelques millisecondes de CPU, loin de la limite gratuite.
 * Si une tâche tourne encore, GitHub met celle-ci en attente (concurrency du
 * workflow) : jamais deux passages en même temps.
 */
export default {
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(lancer(env));
  },
};

async function lancer(env) {
  const r = await fetch(`https://api.github.com/repos/${env.REPO}/actions/workflows/veille.yml/dispatches`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.GH_TOKEN}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "aniscroll-veille",
    },
    body: JSON.stringify({ ref: env.REF }),
  });
  if (r.status !== 204) console.log(`dispatch refusé : ${r.status} ${(await r.text()).slice(0, 300)}`);
}
