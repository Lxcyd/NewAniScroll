/**
 * Le graphe du site, admin exclu : chaque page, onglet, panneau et etat, avec
 * son statut de verification mobile. Ecrit docs/mobile/SITE.md.
 *
 *   node tools/browser-check/site-map.mjs            regenere SITE.md
 *   node tools/browser-check/site-map.mjs --check    echoue s'il manque quelque
 *     chose : page de pages/, redirection de next.config.js, ou fichier qui
 *     ouvre un panneau ; ou si SITE.md n'est plus a jour
 *   node tools/browser-check/site-map.mjs --urls [famille]   adresses a auditer
 *
 * Statut : "" = a revoir, "vu" = captures regardees telephone FR, sinon une
 * reserve ecrite noir sur blanc.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const DOC = "docs/mobile/SITE.md";
const ANIME = "154587/frieren", LONG = "108465/mushoku-tensei", FILM = "21519/your-name";

/** page = fichier sous pages/ ; urls = adresses a auditer ; vers = ou l'on peut aller. */
export const PAGES = [
  { id: "accueil", famille: "Entrée", nom: "Accueil", page: "en/index.tsx", urls: ["/en"], acces: "Icône, onglet Accueil", etats: ["invité vide", "invité avec reprise", "connecté", "chargement"], vers: ["fiche", "lecture", "playlists", "playlist", "sorties", "tendances", "vus", "recherche", "decouvrir", "programme", "reglages", "apropos", "dmca", "sources", "contact"] },
  { id: "racine", famille: "Entrée", nom: "Racine", page: "index.tsx", urls: [], acces: "Redirigée vers l'accueil", vers: ["accueil"] },

  { id: "fiche", famille: "Anime et manga", nom: "Fiche anime", page: "en/anime/[...id].tsx", urls: ["", "#episodes", "#scores", "#characters", "#artworks"].map((h) => `/en/anime/${ANIME}${h}`).concat([`/en/anime/${LONG}`, `/en/anime/${FILM}`]), acces: "Toucher une carte (panneau) ou lien direct (page)", onglets: ["Aperçu", "Épisodes", "Notes", "Personnages", "Visuels"], etats: ["chargement", "titre très long", "film", "à venir", "18+", "manga"], vers: ["lecture", "fiche", "recherche"] },
  { id: "manga", famille: "Anime et manga", nom: "Manga (à venir)", page: "en/manga/[...id].tsx", urls: ["/en/manga/30013"], acces: "Lien direct", vers: ["accueil"] },
  { id: "lecture", famille: "Anime et manga", nom: "Lecture", page: "en/anime/watch/[...info].js", urls: [`/en/anime/watch/${ANIME}?num=1`], acces: "Fiche, reprise de l'accueil, notifications", onglets: ["Épisodes", "Regarder ensemble"], etats: ["chargement", "lecteur en erreur", "paysage"], vers: ["fiche", "lecture"] },

  { id: "populaires", famille: "Catalogues", nom: "Populaires", page: "en/anime/popular.js", urls: ["/en/anime/popular"], acces: "Accueil, titre de rangée", vers: ["fiche"] },
  { id: "tendances", famille: "Catalogues", nom: "Tendances", page: "en/anime/trending.js", urls: ["/en/anime/trending"], acces: "Accueil, titre de rangée", vers: ["fiche"] },
  { id: "recents", famille: "Catalogues", nom: "Épisodes récents", page: "en/anime/recent.js", urls: ["/en/anime/recent"], acces: "Accueil, titre de rangée", vers: ["fiche", "lecture"] },
  { id: "vus", famille: "Catalogues", nom: "Vus récemment", page: "en/anime/recently-watched.js", urls: ["/en/anime/recently-watched"], acces: "Accueil, titre de rangée", etats: ["vide", "rempli"], vers: ["lecture"] },
  { id: "playlists", famille: "Catalogues", nom: "Toutes les playlists", page: "en/playlists.tsx", urls: ["/en/playlists"], acces: "Accueil", vers: ["playlist"] },
  { id: "playlist", famille: "Catalogues", nom: "Playlist", page: "en/playlist/[slug].tsx", urls: ["/en/playlist/sci-fi"], acces: "Tuile de l'accueil", etats: ["tri"], vers: ["fiche", "lecture", "playlist", "playlists"] },
  { id: "sorties", famille: "Catalogues", nom: "Programme, section Année", page: "en/schedule/index.tsx", urls: ["/en/schedule?vue=annee"], acces: "Programme, bandeau de l'accueil", etats: ["un mois", "tous", "mois inconnu", "par note"], vers: ["fiche"] },
  { id: "recherche", famille: "Catalogues", nom: "Recherche", page: "en/search/[...param].tsx", urls: ["/en/search/anime", "/en/search/manga", "/en/search/anime?genres=Action", "/en/search/anime?season=fall&seasonYear=2025", "/en/search/anime?search=zzzzqqqq"], acces: "Menu, genres et tags de la fiche", etats: ["résultats", "aucun résultat", "filtres actifs", "chargement"], vers: ["fiche"] },
  { id: "programme", famille: "Catalogues", nom: "Programme, section Semaine", page: "en/schedule/index.tsx", urls: ["/en/schedule"], acces: "Menu du profil", etats: ["jour vide", "chargement"], vers: ["fiche"] },
  { id: "decouvrir", famille: "Catalogues", nom: "Découvrir", page: "en/discover.tsx", urls: ["/en/discover"], acces: "Onglet Découvrir", etats: ["chargement", "paysage"], vers: ["fiche"] },

  { id: "moi", famille: "Personnel", nom: "Mon profil", page: "en/profile/me.tsx", urls: ["/en/profile/me"], acces: "Onglet Ma liste ou menu du profil ; avec un compte, mène au profil public", onglets: ["Aperçu", "Liste", "Stats", "Badges"], etats: ["liste vide", "liste remplie"], vers: ["profil", "fiche", "reglages"] },
  { id: "profil", famille: "Personnel", nom: "Profil public", page: "en/profile/[user].tsx", urls: [], acces: "Mon profil, amis, lien partagé", onglets: ["Aperçu", "Liste", "Stats", "Badges", "Amis"], etats: ["le mien", "celui d'un autre", "privé", "introuvable", "édition des blocs", "studio"], vers: ["fiche", "profil", "reglages"] },

  { id: "reglages", famille: "Compte", nom: "Réglages", page: "en/settings.tsx", urls: ["/en/settings"], acces: "Menu, profil", onglets: ["une puce par section"], etats: ["invité", "connecté"], vers: ["apropos", "dmca", "sources", "contact"] },
  { id: "anilist", famille: "Compte", nom: "Retour de connexion AniList", page: "en/auth/anilist.tsx", urls: ["/en/auth/anilist"], acces: "AniList", etats: ["en cours", "échec"], vers: ["accueil"] },
  { id: "motdepasse", famille: "Compte", nom: "Nouveau mot de passe", page: "reset-password.tsx", urls: ["/reset-password", "/reset-password?token=test"], acces: "Courriel", etats: ["lien valable", "lien sans jeton"], vers: ["accueil"] },

  { id: "apropos", famille: "Pages cachées", nom: "À propos", page: "en/about.tsx", urls: ["/en/about"], acces: "Pied de page", vers: ["accueil"] },
  { id: "contact", famille: "Pages cachées", nom: "Contact", page: "en/contact.tsx", urls: ["/en/contact"], acces: "Pied de page", vers: ["accueil"] },
  { id: "dmca", famille: "Pages cachées", nom: "DMCA", page: "en/dmca.tsx", urls: ["/en/dmca"], acces: "Pied de page", vers: ["accueil"] },
  { id: "sources", famille: "Pages cachées", nom: "Sources", page: "en/sources.tsx", urls: ["/en/sources"], acces: "Pied de page", vers: ["accueil"] },
  { id: "retire", famille: "Pages cachées", nom: "Contenu retiré", page: "en/removed.tsx", urls: ["/en/removed"], acces: "Titre retiré du site", vers: ["accueil"] },
  { id: "introuvable", famille: "Pages cachées", nom: "404", page: "404.tsx", urls: ["/en/nimporte"], acces: "Adresse inconnue", vers: ["accueil"] },
  { id: "erreur", famille: "Pages cachées", nom: "Erreur", page: "_error.tsx", urls: [], acces: "Panne du serveur", vers: ["accueil"] },
  { id: "horsligne", famille: "Pages cachées", nom: "Hors ligne", page: "_offline.tsx", urls: ["/_offline"], acces: "Pas de réseau", vers: ["accueil"] },
];

export const REDIRECTIONS = { "/": "accueil", "/:l(en|fr)/releases": "programme, section Année", "/donate": "Ko-fi", "/changelogs": "GitHub", "/github": "GitHub", "/discord": "Discord" };

/** Panneaux, fenetres et menus : [nom, fichier, ou on l'ouvre]. */
export const PANNEAUX = [
  ["Fiche en panneau", "components/fiche/FicheSheet.tsx", "toute carte"],
  ["Aperçu à l'appui long", "components/shared/HoverPreview/PreviewSheet.tsx", "appui long sur une carte"],
  ["Bande-annonce en plein écran", "components/anime/v2/TrailerTile.tsx", "fiche"],
  ["Recherche rapide", "components/shared/searchPalette.tsx", "onglet Recherche"],
  ["Menu du profil", "components/shared/mobile/AccountSheet.tsx", "onglet Profil"],
  ["Connexion et inscription", "components/auth/AuthModal.tsx", "menu du profil, réglages"],
  ["Confirmer son mot de passe", "components/auth/Confirme.tsx", "réglages, avant une action sensible"],
  ["Lecteurs préférés et interdits", "components/settings/FenetreLecteurs.tsx", "réglages, Lecture"],
  ["Remettre les réglages en commun", "components/auth/ReglagesCommuns.tsx", "réglages, compte connecté"],
  ["Notifications", "components/notifications/Cloche.tsx", "menu du profil"],
  ["Notifications, panneau du PC", "components/notifications/PanneauPC.tsx", "cloche de la barre du haut"],
  ["Notifications, en attendant leur code", "components/notifications/Attente.tsx", "cloche, page encore en chargement"],
  ["Activer les notifications", "components/notifications/PropositionPush.tsx", "première connexion, ou la cloche"],
  ["Guide des notifications", "components/notifications/GuideNotifs.tsx", "réglages, ou la proposition"],
  ["Nouveautés", "components/shared/ChangelogModal.tsx", "menu, badge de version"],
  ["Nouveautés à l'ouverture", "components/shared/changelogs.tsx", "nouvelle version"],
  ["Signaler un problème", "components/shared/ReportModal.tsx", "menu, lecteur"],
  ["Notice empilée", "components/shared/NoticeStack.tsx", "automatique"],
  ["Badge débloqué", "components/shared/AchievementToast.tsx", "automatique"],
  ["Confettis du nouvel an", "components/shared/NouvelAn.tsx", "première visite, du 1er au 7 janvier"],
  ["Noter", "components/shared/RateModal.tsx", "fin d'un anime"],
  ["Éditeur de liste", "components/shared/listEditor.tsx", "fiche, cartes, profil"],
  ["Confirmation dangereuse", "components/shared/DangerConfirmModal.tsx", "réglages"],
  ["Sens de synchronisation", "components/shared/SyncDirectionModal.tsx", "réglages, connexion"],
  ["Volume au survol", "components/shared/HoverVolume.tsx", "PC seulement"],
  ["Aperçu au survol", "components/shared/HoverPreview/HoverPreviewProvider.tsx", "PC ; appui long au doigt"],
  ["Carte d'aperçu", "components/shared/HoverPreview/PreviewCard.tsx", "PC ; appui long au doigt"],
  ["Affiche en grand (PC)", "components/anime/v2/AfficheEnGrandPC.tsx", "fiche, PC seulement"],
  ["Roulette des mois", "components/sorties/Roulette.tsx", "sorties de l'année"],
  ["Retirer de l'historique", "components/home/historyOptions.js", "accueil, vus récemment"],
  ["Filtres de recherche", "components/search/TouchFilters.tsx", "recherche"],
  ["Pour toi", "components/discover/ForYouPanel.tsx", "découvrir"],
  ["Réglages du défilement", "components/discover/ScrollerSettingsPanel.tsx", "découvrir"],
  ["Choix de la saison", "components/anime/v2/Episodes.tsx", "fiche, épisodes"],
  ["Openings et endings", "components/anime/v2/OpEdPanel.tsx", "fiche, épisodes"],
  ["Graphe des relations", "components/anime/v2/RelationsGraph.tsx", "fiche, aperçu"],
  ["Bande-annonce", "components/anime/v2/TrailerVidstack.tsx", "fiche, aperçu"],
  ["Notes par épisode", "components/anime/v2/ScoresTab.tsx", "fiche, notes"],
  ["Les amis qui regardent", "components/anime/v2/AmisFiche.tsx", "fiche"],
  ["Personnage et sa voix", "components/anime/v2/FenetrePerso.tsx", "fiche, onglet Personnages"],
  ["Image en plein écran", "components/anime/v2/Artworks.tsx", "fiche, visuels"],
  ["Trier et filtrer", "components/profile/ListSortFilter.tsx", "profil, liste"],
  ["Gérer les listes", "components/profile/ListManager.tsx", "profil, liste"],
  ["Choix d'une liste", "components/profile/ProfileList.tsx", "profil, liste"],
  ["Tirage au sort", "components/profile/RandomReveal.tsx", "profil, liste"],
  ["Badge en détail", "components/profile/ProfileBadges.tsx", "profil, badges"],
  ["Ajouter un ami", "components/profile/ProfileFriends.tsx", "profil, amis"],
  ["Bibliothèque de blocs", "components/profile/BlockLibrary.tsx", "profil, édition"],
  ["Réinitialiser les blocs", "components/profile/ResetWidgetsButton.tsx", "profil, édition"],
  ["Réglages d'un bloc", "components/profile/WidgetGrid.tsx", "profil, édition"],
  ["Choix d'un réglage de bloc", "components/profile/WidgetSettings.tsx", "profil, édition"],
  ["Jour du calendrier", "components/profile/widgets/CalendarBlock.tsx", "profil, bloc calendrier"],
  ["Détail d'activité", "components/profile/widgets/HeatmapBlock.tsx", "profil, bloc activité"],
  ["Aperçu d'un titre de bloc", "components/profile/widgets/ListBlocks.tsx", "profil, blocs de liste"],
  ["Animes en commun", "components/profile/widgets/ExtraBlocks.tsx", "profil d'un autre"],
  ["Bannière et musique", "components/profile/ProfileHero.tsx", "profil"],
  ["Astuce son", "components/profile/SoundTip.tsx", "profil avec musique"],
  ["Studio du profil", "components/profile/BannerStudio.tsx", "profil, modifier"],
  ["Visite du studio", "components/profile/StudioTour.tsx", "première ouverture du studio"],
  ["Ordre des langues", "components/watch/primary/LangPreferenceModal.tsx", "première lecture, réglages"],
  ["Raccourcis", "components/watch/primary/ShortcutEditor.tsx", "réglages, lecteur"],
  ["Style des sous-titres", "components/watch/primary/SubtitleSettings.tsx", "lecteur, réglages"],
  ["Menus du lecteur", "components/watch/primary/UniversalPlayer.tsx", "lecteur"],
  ["Menu des sous-titres", "components/watch/primary/MenuSousTitres.tsx", "lecteur, sur PC"],
  ["Aperçu de la barre de lecture", "components/watch/primary/HoverPreview.tsx", "lecteur"],
  ["Choix de la télé", "components/tele/ChoixTele.tsx", "lecteur, bouton Diffuser"],
  ["Télécommande de la télé", "components/tele/Telecommande.tsx", "toutes les pages pendant une diffusion"],
  ["Lecteur de la télé", "components/tele/LecteurTele.tsx", "télécommande de la télé"],
  ["Passer l'opening", "components/watch/primary/SkipOverlay.tsx", "lecteur"],
  ["Liste d'épisodes", "components/watch/secondary/episodeLists.tsx", "lecture"],
  ["Regarder ensemble", "components/watch/party/WatchPartyPanel.tsx", "lecture"],
  ["Discussion plein écran", "components/watch/party/FullscreenChat.tsx", "lecture à plusieurs"],
  ["Émojis", "components/watch/party/EmojiButton.tsx", "lecture à plusieurs"],
  ["Serveur, langue, couleur", "components/settings/Reglages.tsx", "réglages"],
  ["Vidéo de l'aperçu", "components/shared/HoverPreview/ApercuVideo.tsx", "aperçu à l'appui long"],
  ["Aide d'un réglage", "components/settings/AideFenetre.tsx", "réglages, petit « i »"],
  ["Fenêtres des réglages", "components/settings/Fenetres.tsx", "réglages"],
  ["Couleur libre", "components/settings/Apparence.tsx", "réglages, apparence"],
  ["Choix d'une ligne de réglage", "components/settings/Lignes.tsx", "réglages"],
];

/** Ce qui a ete regarde. Une cle absente = a revoir. */
export const STATUTS = JSON.parse(readFileSync(new URL("./site-map.json", import.meta.url), "utf8"));

const git = (...a) => { try { return execFileSync("git", a, { encoding: "utf8" }).split("\n").filter(Boolean); } catch { return []; } };
export function manques() {
  const out = [];
  const connues = new Set(PAGES.map((p) => `pages/${p.page}`));
  for (const f of git("ls-files", "-co", "--exclude-standard", "pages")) {
    if (/^pages\/(api|admin)\/|\/_(app|document)\.|\.(json|css)$/.test(f)) continue;
    if (!connues.has(f)) out.push(`page absente du graphe : ${f}`);
    connues.delete(f);
  }
  for (const f of connues) out.push(`page du graphe disparue : ${f}`);
  const conf = readFileSync("next.config.js", "utf8");
  const bloc = conf.slice(conf.indexOf("async redirects()"));
  for (const [, s] of bloc.slice(0, bloc.indexOf("\n  },")).matchAll(/source: "([^"]+)"/g)) if (!(s in REDIRECTIONS)) out.push(`redirection absente : ${s}`);
  const panneaux = new Set(PANNEAUX.map((p) => p[1]));
  for (const f of git("grep", "-lE", "<(Sheet|AdaptiveDialog|ImageViewer)\\b|createPortal\\(|role=\"(alert)?dialog\"", "--", "components", "pages")) {
    if (/^(components|pages)\/admin\/|^components\/mobile\/|lab\/mobile|PageScrollbar|RouteSkeleton/.test(f)) continue;
    if (!panneaux.has(f)) out.push(`panneau absent du graphe : ${f}`);
  }
  const ids = new Set(PAGES.map((p) => p.id));
  for (const p of PAGES) for (const v of p.vers) if (!ids.has(v)) out.push(`lien vers un ecran inconnu : ${p.id} -> ${v}`);
  for (const k of Object.keys(STATUTS)) if (!ids.has(k) && !panneaux.has(k)) out.push(`statut sans ecran : ${k}`);
  return out;
}

export function document() {
  const familles = [...new Set(PAGES.map((p) => p.famille))];
  const st = (k) => STATUTS[k] || "à revoir";
  const L = ["# Tous les écrans du site", "", "Généré par `tools/browser-check/site-map.mjs` : ne pas modifier à la main. Admin exclu.", "« vu » = captures regardées sur téléphone, avec l'encoche. Les statuts sont dans `site-map.json`.", ""];
  L.push("```mermaid", "flowchart LR");
  familles.forEach((f, i) => { L.push(`  subgraph F${i}["${f}"]`); for (const p of PAGES.filter((x) => x.famille === f)) L.push(`    ${p.id}["${p.nom}"]`); L.push("  end"); });
  for (const p of PAGES) for (const v of p.vers) if (v !== p.id) L.push(`  ${p.id} --> ${v}`);
  L.push("```", "");
  for (const f of familles) {
    L.push(`## ${f}`, "", "| Écran | On y arrive par | Onglets | États | Mobile |", "| --- | --- | --- | --- | --- |");
    for (const p of PAGES.filter((x) => x.famille === f)) L.push(`| [${p.nom}](${encodeURI(`../../pages/${p.page}`)}) | ${p.acces} | ${(p.onglets || []).join(", ") || "–"} | ${(p.etats || []).join(", ") || "–"} | ${st(p.id)} |`);
    L.push("");
  }
  L.push("## Panneaux, fenêtres et menus", "", "| Panneau | Ouvert depuis | Mobile |", "| --- | --- | --- |");
  for (const [nom, fichier, ou] of PANNEAUX) L.push(`| [${nom}](${encodeURI(`../../${fichier}`)}) | ${ou} | ${st(fichier)} |`);
  L.push("", "## Redirections", "", "| Adresse | Arrivée |", "| --- | --- |", ...Object.entries(REDIRECTIONS).map(([a, b]) => `| \`${a.replace("|", "\\|")}\` | ${b} |`), "");
  return L.join("\n");
}

if (process.argv[1]?.endsWith("site-map.mjs")) {
  const i = process.argv.indexOf("--urls");
  if (i > 0) { const f = process.argv[i + 1]; console.log(PAGES.filter((p) => !f || p.famille === f || p.id === f).flatMap((p) => p.urls).join("\n")); process.exit(0); }
  const m = manques(), doc = document();
  if (process.argv.includes("--check")) { let actuel = ""; try { actuel = readFileSync(DOC, "utf8"); } catch {} if (actuel !== doc) m.push(`${DOC} n'est plus a jour : node tools/browser-check/site-map.mjs`); }
  else writeFileSync(DOC, doc);
  if (m.length) { console.error(m.join("\n")); process.exit(1); }
  console.log(`site-map : ${PAGES.length} pages, ${PANNEAUX.length} panneaux, ${Object.keys(STATUTS).length} vus`);
}
