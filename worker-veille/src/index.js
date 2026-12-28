/**
 * L'HORLOGER des taches GitHub (voir wrangler.toml) : seul a lancer les
 * workflows planifies, par workflow_dispatch, toutes les 10 min.
 *
 * Pourquoi lui et pas les horaires GitHub (`schedule`) : ceux-ci partaient avec
 * 14 a 21 h de retard et en sautaient (lot OP/ED : 1 passage par jour au lieu de
 * 4), et les retards tombaient l'apres-midi sur les 12 machines de l'OP/ED.
 * Depuis le 16/12/2026 il n'y a plus aucun `schedule` dans les workflows qu'il
 * lance ; le filet est .github/workflows/horloger-filet.yml.
 *
 * PLAN DE CHARGE : le compte gratuit fait tourner 20 machines a la fois.
 *   - 03:10 -> ~05:00 UTC : copie de nuit anime-sama / voir-anime, 20 machines.
 *     Rien de lourd dans cette fenetre ; le lot OP/ED s'arrete a 02:40 et ne
 *     repart qu'a 05:20 (garde dans oped-lot.yml).
 *   - le reste du jour : lot OP/ED (12 machines, s'enchaine seul) + les petites
 *     taches, chacune a une heure differente.
 * Si une tache tourne encore, GitHub met la suivante en attente (concurrency du
 * workflow) : jamais deux passages en meme temps.
 *
 * Quelques millisecondes de CPU et 1 a 4 appels par declenchement : loin de la
 * limite gratuite.
 */
export default {
  async scheduled(event, env, ctx) {
    const d = new Date(event.scheduledTime);
    for (const t of dues(d, env)) ctx.waitUntil(lance(env, t));
  },
};

/**
 * Les taches dues a ce declenchement (UTC ; il y en a un par dizaine de
 * minutes). Renvoie [{ fichier, ref, inputs, siLibre }] ; `siLibre` = ne pas
 * lancer si un passage tourne ou attend deja (le lot OP/ED s'enchaine seul : le
 * Worker n'est que son filet).
 */
export function dues(d, env = {}) {
  const REF = env.REF || "main";
  const LECTEURS = env.REF_LECTEURS || "dev";
  const h = d.getUTCHours();
  const dz = Math.floor(d.getUTCMinutes() / 10);
  const lundi = d.getUTCDay() === 1;
  const a = (heure, dizaine) => h === heure && dz === dizaine;
  const out = [];
  const add = (fichier, ref, inputs = {}, siLibre = false) => out.push({ fichier, ref, inputs, siLibre });

  // Le surveillant du catalogue AniList, toutes les 10 min.
  add("veille.yml", REF);

  // Les rappels d'episode (« Ajouter un rappel ») : l'alerte part 10 a 15 min au plus apres
  // l'heure officielle. Une minute de machine, aucune ligne lue quand rien n'est du.
  add("rappels.yml", LECTEURS);

  // Copies des lecteurs. La complete la nuit : anime-sama freine notre Worker
  // pendant qu'elle tourne. Anizone toutes les 3 h et pas chaque heure : leur
  // serveur est deja tombe pendant un remplissage.
  if (a(3, 1)) add("anime-sama-parite.yml", LECTEURS, { sources: "toutes" });
  if (h % 2 === 0 && dz === 3) add("anime-sama-parite.yml", LECTEURS, { sources: "frais" });
  if (h % 3 === 1 && dz === 0) add("anizone-seed.yml", LECTEURS);
  // Les adresses anime-sama (apprendre.mjs, ~1 h) : loin de la copie de nuit,
  // pendant laquelle anime-sama refuse notre Worker (18/12/2026).
  if (a(12, 4)) add("anime-sama-parite.yml", LECTEURS, { sources: "adresses" });

  // Lot OP/ED : la branche `oped-lot` porte le workflow qui s'enchaine et la
  // garde de la fenetre de nuit. Quatre creneaux de secours.
  if (a(5, 2) || a(10, 5) || a(16, 2) || a(21, 5)) add("oped-lot.yml", "oped-lot", {}, true);

  // La liste d'animes du lot, refaite le lundi apres la copie de nuit : nouveaux
  // animes, nouveaux episodes, nouvelles adresses (tools/oped/fusionne-liste.mjs).
  if (lundi && a(4, 5)) add("oped-base.yml", LECTEURS, { quoi: "liste" });
  // Les generiques des 3 derniers jours vers le site ; une ligne inchangee n'est pas reecrite.
  if (a(6, 3)) add("oped-base.yml", LECTEURS, { quoi: "neuf" });

  // Veille des lecteurs par episode (v2, tools/sondes/veille.mts : 4 machines,
  // ~100 min, aucun appel au site). Toutes les 2 h de 05:40 a 23:40 : le
  // passage de 23:40 finit vers 01:30, rien ne deborde sur la copie de nuit.
  if (dz === 4 && h % 2 === 1 && h >= 5) add("veille-lecteurs.yml", LECTEURS);

  // Catalogue AniList : avant la copie de nuit (75 + 120 min au plus).
  if (a(0, 3)) add("refresh-cache.yml", REF);
  // Copies de listes externes (quelques minutes), fribb le lundi.
  if (a(2, 0)) add("copies-externes.yml", REF, { quoi: "quotidien" });
  if (lundi && a(5, 4)) add("copies-externes.yml", REF, { quoi: "fribb" });

  // Images et musique, apres la copie de nuit, etalees.
  if (a(6, 0)) add("refresh-fanarts.yml", REF);
  if (a(6, 3)) add("sync-aniplaylist.yml", REF);
  if (a(7, 0)) add("resolve-oped-youtube.yml", REF);
  // Wallhaven : un seul creneau par jour depuis le 08/12/2026 (le rattrapage est
  // fini, chaque passage lisait ~30 000 lignes Turso pour quelques images).
  if (a(8, 1)) add("wallhaven.yml", REF);

  // Statistiques : tout a 06:40, la section « automatisations » chaque heure.
  if (a(6, 4)) add("stats-site.yml", REF);
  else if (dz === 1) add("stats-site.yml", REF, { sections: "automatisations" });

  return out;
}

const gh = (env, chemin, init = {}) =>
  fetch(`https://api.github.com/repos/${env.REPO}${chemin}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${env.GH_TOKEN}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "aniscroll-veille",
    },
  });

/** Un passage de ce workflow tourne-t-il ou attend-il deja ? (en cas de doute : oui) */
async function occupe(env, fichier) {
  for (const status of ["in_progress", "queued", "pending", "waiting"]) {
    const r = await gh(env, `/actions/workflows/${fichier}/runs?status=${status}&per_page=1`);
    if (!r.ok) return true;
    if ((await r.json()).total_count > 0) return true;
  }
  return false;
}

async function lance(env, { fichier, ref, inputs, siLibre }) {
  if (siLibre && (await occupe(env, fichier))) return;
  const r = await gh(env, `/actions/workflows/${fichier}/dispatches`, {
    method: "POST",
    body: JSON.stringify({ ref, inputs }),
  });
  if (r.status !== 204) console.log(`dispatch refuse (${fichier}@${ref}) : ${r.status} ${(await r.text()).slice(0, 300)}`);
}
