/**
 * LE CRON DE GITHUB N'EST PLUS QU'UN SECOURS (14/12/2026). Prevue a 3 h 17, la copie
 * partait entre 11 h 30 et 19 h 40 UTC. Le Worker aniscroll-veille la lance a l'heure ;
 * quand GitHub se reveille ensuite, rien ne doit etre refait — d'autant qu'anime-sama
 * refuse notre Worker pendant la copie.
 *
 * Ne joue que pour un passage lance par `schedule` : un lancement a la main ou par le
 * Worker tourne toujours. Dans le doute (GitHub muet), on laisse tourner.
 */
const DELAI_H = 18;

export async function sortSiDejaFait(workflow) {
  if (process.env.GITHUB_EVENT_NAME !== "schedule") return;
  const depuis = new Date(Date.now() - DELAI_H * 3600e3).toISOString();
  let runs = [];
  try {
    const r = await fetch(
      `https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}/actions/workflows/${workflow}/runs?event=workflow_dispatch&status=success&per_page=50&created=%3E${encodeURIComponent(depuis)}`,
      { headers: { Accept: "application/vnd.github+json", "User-Agent": "aniscroll" }, signal: AbortSignal.timeout(15000) },
    );
    if (r.ok) runs = (await r.json()).workflow_runs || [];
  } catch { /* GitHub muet : on laisse tourner */ }
  // Le titre vient de `run-name` : les passages « frais » ne comptent pas.
  const fait = runs.find((x) => /\(toutes\)/.test(x.display_title || ""));
  if (!fait) return;
  console.log(`deja fait : ${fait.display_title}, ${fait.created_at} — rien a refaire`);
  process.exit(0);
}
