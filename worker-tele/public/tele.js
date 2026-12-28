/* La page qu'une tele affiche. ES5 seulement : les Samsung de 2018 ont Chromium 56, les LG de
   la meme annee Chromium 53. Deux facons d'y etre commande, un seul lecteur :
     - Chromecast (« CrKey ») : le recepteur de Google ouvre cette page et la commande ;
     - toute autre tele : un code a l'ecran, relaye par le Worker (src/index.js).        */
(function () {
  "use strict";
  var $ = function (i) { return document.getElementById(i); };
  var corps = document.body, v = $("v"), st = $("st");
  var CAST = /CrKey/i.test(navigator.userAgent) || /[?&]cast=1/.test(location.search);
  var FR = !/^en/i.test(navigator.language || "fr");
  var T = FR ? {
    t1: "Sur votre téléphone ou votre ordinateur, ouvrez un épisode sur aniscroll.com,\nappuyez sur Diffuser, puis entrez ce code :",
    t2: "Le code change toutes les 10 minutes.",
    pret: "C'est connecté.\nChoisissez un épisode sur votre téléphone.",
    morceaux: { op: "Intro", ed: "Outro", recap: "Récap", episode: "Épisode" }, ok: "Appuyez sur OK pour le son", perdu: "Connexion perdue, nouvel essai…",
    vieux: "Le navigateur de cette télé est trop ancien pour lire les vidéos d'AniScroll.",
    panne: "Impossible d'obtenir un code. Nouvel essai…"
  } : {
    t1: "On your phone or computer, open an episode on aniscroll.com,\npress Cast, then enter this code:",
    t2: "The code changes every 10 minutes.",
    pret: "Connected.\nPick an episode on your phone.",
    morceaux: { op: "Intro", ed: "Outro", recap: "Recap", episode: "Episode" }, ok: "Press OK for sound", perdu: "Connection lost, retrying…",
    vieux: "This TV's browser is too old to play AniScroll videos.",
    panne: "Couldn't get a code. Retrying…"
  };
  $("t1").textContent = T.t1; $("t2").textContent = T.t2; $("pret").textContent = T.pret;

  function dit(id, texte) {
    var e = $(id); e.innerHTML = "";
    if (!texte) { e.style.display = "none"; return; }
    var s = document.createElement("span"); s.textContent = texte; e.appendChild(s); e.style.display = "block";
  }

  /* ── Sous-titres : dessines par nous, donc a la bonne taille sur toute tele ── */
  var R = { taille: 100, couleur: "#FFFFFF", fond: false, couleurFond: "#000000", opaciteFond: 0.8, police: "sans-serif", position: 92, decalage: 0, accent: "" };
  var repliques = [], affiche = "", demande = 0, pisteLa = "";
  function secondes(h) {
    var p = h.replace(",", ".").split(":"), n = 0;
    for (var i = 0; i < p.length; i++) n = n * 60 + parseFloat(p[i]);
    return n;
  }
  function lisVtt(texte) {
    var out = [], vus = {}, blocs = texte.replace(/\r/g, "").split(/\n\n+/);
    for (var i = 0; i < blocs.length; i++) {
      var lignes = blocs[i].split("\n"), k = 0;
      while (k < lignes.length && lignes[k].indexOf("-->") < 0) k++;
      if (k >= lignes.length) continue;
      var m = lignes[k].match(/([\d:.,]+)\s*-->\s*([\d:.,]+)(.*)/);
      if (!m) continue;
      var t = document.createElement("textarea"); // seulement pour lire &amp; &nbsp;…
      t.innerHTML = lignes.slice(k + 1).join("\n").replace(/<[^>]*>/g, "").replace(/\{\\[^}]*\}/g, "").replace(/^\s+|\s+$/g, "");
      var ligne = /line:(-?\d+(?:\.\d+)?)%/.exec(m[3]);
      // Frembed repete des repliques : une seule fois chacune.
      var cle = m[1] + m[2] + t.value;
      if (t.value.replace(/\s/g, "") && !vus[cle]) vus[cle] = out.push({ a: secondes(m[1]), b: secondes(m[2]), t: t.value, haut: !!ligne && parseFloat(ligne[1]) < 40 });
    }
    return out;
  }
  function chargePiste(p) {
    /* Un reglage change (taille, couleur…) : la piste est deja la, on ne la redemande pas. */
    var src = p ? p.src : "";
    if (src === pisteLa) return;
    pisteLa = src;
    var moi = ++demande; repliques = [];
    /* Envoyee a un Chromecast par Chrome, la video peut partir seule, sans la page ni donc nos
       sous-titres : interdit quand il y en a. Sans eux, c'est la qualite d'origine. */
    v.disableRemotePlayback = !!p;
    if (!p) return;
    var x = new XMLHttpRequest();
    // Un .ass (anizone) passe par notre Worker, qui n'en garde que le texte.
    x.open("GET", p.ass ? "/st.vtt?p=0&u=" + encodeURIComponent(p.src) : p.src);
    x.onload = function () { if (moi === demande && x.status < 400) repliques = lisVtt(x.responseText); else if (moi === demande) pisteLa = ""; };
    x.send();
  }
  /** L'image peut etre plus petite que l'ecran (4:3, 21:9) : les tailles suivent l'image. */
  function image() {
    var W = window.innerWidth, H = window.innerHeight, r = v.videoWidth ? v.videoWidth / v.videoHeight : 16 / 9;
    var h = Math.min(H, W / r);
    return { h: h, y: (H - h) / 2, H: H };
  }
  function rgba(hex, a) {
    return "rgba(" + parseInt(hex.substr(1, 2), 16) + "," + parseInt(hex.substr(3, 2), 16) + "," + parseInt(hex.substr(5, 2), 16) + "," + a + ")";
  }
  function dessine() {
    var t = v.currentTime - R.decalage, bas = [], haut = false;
    for (var i = 0; i < repliques.length; i++) if (t >= repliques[i].a && t < repliques[i].b) { bas.push(repliques[i].t); haut = haut || repliques[i].haut; }
    var texte = bas.join("\n");
    if (texte !== affiche) {
      affiche = texte; st.innerHTML = "";
      if (texte) { var s = document.createElement("span"); s.textContent = texte; st.appendChild(s); }
    }
    if (!texte) return;
    var im = image(), px = im.h * 0.054 * R.taille / 100, e = Math.max(1, px * 0.06), q = st.firstChild.style;
    st.style.fontSize = px + "px"; st.style.color = R.couleur; st.style.fontFamily = R.police;
    q.background = R.fond ? rgba(R.couleurFond, R.opaciteFond) : "transparent";
    q.textShadow = R.fond ? "none" : [[-e, -e], [e, -e], [-e, e], [e, e], [0, e * 1.6]].map(function (c) { return c[0] + "px " + c[1] + "px " + e * 0.6 + "px #000"; }).join(",");
    /* 5 % de marge : beaucoup de teles rognent les bords de l'image. */
    if (haut) { st.style.top = im.y + im.h * 0.05 + "px"; st.style.bottom = "auto"; }
    else { st.style.top = "auto"; st.style.bottom = Math.max(im.H * (corps.classList.contains("montre") ? 0.31 : 0.05), im.H - im.y - im.h * R.position / 100) + "px"; }
  }
  setInterval(dessine, 100);

  function regle(r) { for (var k in r) if (Object.prototype.hasOwnProperty.call(R, k) && r[k] != null) R[k] = r[k]; teinte(); }

  /* ── La couleur du site, plus claire : sur une tele, le meme code parait trop sombre
        (Luc, 26/12/2026). Un seul reglage : CLARTE. ── */
  var CLARTE = 0.08, teinteLa = "";
  function eclaircis(hex) {
    var c = [1, 3, 5].map(function (i) { return parseInt(hex.substr(i, 2), 16) / 255; });
    var M = Math.max.apply(null, c), m = Math.min.apply(null, c), l = (M + m) / 2, d = M - m, h = 0;
    var s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
    if (d) h = M === c[0] ? ((c[1] - c[2]) / d + 6) % 6 : M === c[1] ? (c[2] - c[0]) / d + 2 : (c[0] - c[1]) / d + 4;
    l = Math.min(0.85, l + CLARTE); s = d ? Math.min(1, s + CLARTE) : 0;
    return "hsl(" + Math.round(h * 60) + "," + Math.round(s * 100) + "%," + Math.round(l * 100) + "%)";
  }
  function teinte() {
    if (!/^#[0-9a-f]{6}$/i.test(R.accent) || R.accent === teinteLa) return;
    teinteLa = R.accent;
    var e = $("teinte") || document.head.appendChild(document.createElement("style"));
    e.id = "teinte"; e.textContent = ".marque,#intro{color:" + eclaircis(R.accent) + "}#rail i{background:" + eclaircis(R.accent) + "}#nom i{text-shadow:0 0 4vh " + eclaircis(R.accent).replace("hsl", "hsla").replace(")", ",.29)") + "}";
  }

  /* ── Habillage ── */
  var media = null, cache = 0;
  function heure(s) { s = Math.max(0, Math.floor(s || 0)); var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return (h ? h + ":" + (m < 10 ? "0" : "") : "") + m + ":" + ("0" + s % 60).slice(-2); }
  function montre(garde) {
    if (!media) return;
    corps.classList.add("montre"); clearTimeout(cache);
    if (!garde) cache = setTimeout(function () { corps.classList.remove("montre"); }, 3500);
  }
  /* Les morceaux viennent tout decoupes du site (`decoupe`, lib/watch/chapitres.ts). */
  var morceaux = [], barre = "";
  function dureeDe() { return isFinite(v.duration) && v.duration > 0 ? v.duration : 0; }
  function segments(m) {
    if (!media || m.episode !== media.episode || m.server !== media.server) return;
    morceaux = (m.segments || []).filter(function (x) { return x.end > x.start; }); barre = ""; peins();
  }
  function peins() {
    var d = dureeDe(), t = v.currentTime, r = $("rail"), i;
    var l = d && morceaux.length ? morceaux : [{ start: 0, end: d || 1, type: "" }];
    var cle = d + ":" + l.length + ":" + l[0].end;
    if (cle !== barre) {
      barre = cle; r.innerHTML = "";
      for (i = 0; i < l.length; i++) {
        var e = document.createElement("span"); e.style.width = (l[i].end - l[i].start) / (d || 1) * 100 + "%";
        e.appendChild(document.createElement("b")).appendChild(document.createElement("i")); r.appendChild(e);
      }
    }
    var nom = "";
    for (i = 0; i < l.length; i++) {
      r.children[i].firstChild.firstChild.style.width = Math.min(1, Math.max(0, (t - l[i].start) / (l[i].end - l[i].start))) * 100 + "%";
      if (t >= l[i].start && t < l[i].end && l[i].type) nom = T.morceaux[l[i].type] || "";
    }
    $("ici").textContent = heure(t) + (nom ? " · " + nom : ""); $("duree").textContent = d ? heure(d) : "";
  }
  setInterval(function () { if (corps.classList.contains("montre")) peins(); }, 250);
  /* ── Connexion : le logo, le temps que l'episode charge dessous. Il s'efface a la premiere image qui
        bouge, sans duree minimale : la video jouait deja, avec le son, derriere lui (Luc, 27/12/2026). ── */
  var introA = 0;
  function intro() {
    if (introA) return;
    introA = Date.now(); corps.classList.add("intro");
    var avant = -1, pret = 0, fin = setInterval(function () {
      var la = media && !corps.classList.contains("charge");
      pret = la ? pret || Date.now() : 0;
      /* Chargee mais immobile (en pause, ou lecture refusee par Chrome) : 0,8 s, puis on montre. */
      var bouge = la && (!v.paused && !v.seeking && avant >= 0 && v.currentTime > avant || Date.now() - pret > 800);
      avant = v.paused || v.seeking ? -1 : v.currentTime;
      if (!bouge && Date.now() - introA < (media ? 12000 : 5000)) return;
      clearInterval(fin);
      /* Chaque lettre part d'ou elle est, meme si la video arrive avant la fin de la vague. */
      var l = $("nom").children, i, s;
      for (i = 0; i < l.length; i++) {
        s = getComputedStyle(l[i]); l[i].style.transform = s.transform; l[i].style.opacity = s.opacity;
      }
      for (i = 0; i < l.length; i++) l[i].style.animation = "none";
      l[0].offsetWidth;
      for (i = 0; i < l.length; i++) {
        l[i].style.transition = "transform .26s cubic-bezier(.6,0,.9,.4) " + i * 25 + "ms, opacity .26s cubic-bezier(.6,0,.9,.4) " + i * 25 + "ms";
        l[i].style.transform = "translateY(-16.7vh)"; l[i].style.opacity = 0;
      }
      corps.classList.add("ouvre");
      setTimeout(function () { corps.classList.remove("intro"); corps.classList.remove("ouvre"); }, 480);
    }, 40);
  }
  function couverture(u) {
    var la = /^https:\/\/[^"\\]+$/.test(u || "");
    if (la) $("cover").src = u; else $("cover").removeAttribute("src");
    corps.classList[la ? "add" : "remove"]("couv");
  }
  function infos(m) { if (media && media.aniId === m.aniId) couverture(m.cover); }
  function sousTitres(m) {
    regle(m.reglages || {});
    if (media && m.piste !== undefined) { media.piste = m.piste; chargePiste(media.pistes && media.pistes[m.piste]); }
    dessine();
  }
  function nouvelEpisode(m, piste) {
    if (!media || media.aniId !== m.aniId) couverture(m.cover); else if (m.cover) couverture(m.cover);
    pisteLa = null; // null : un nouvel episode sans piste efface bien l'ancienne
    media = m;
    corps.classList.remove("attente"); corps.classList.remove("pause"); corps.classList.remove("patiente"); corps.classList.add("charge");
    morceaux = []; barre = ""; dit("etat", "");
    $("affiche").style.backgroundImage = /^https:\/\/[^"\\]+$/.test(m.image || "") ? 'url("' + m.image + '")' : "none";
    $("titre").textContent = m.titre || ""; $("sous").textContent = m.sousTitre || "";
    chargePiste(m.pistes && m.pistes[piste]);
    montre(true); peins();
  }
  function lit() { corps.classList.remove("charge"); corps.classList.remove("patiente"); corps.classList.remove("pause"); }
  v.addEventListener("playing", function () { dit("etat", ""); lit(); montre(); });
  v.addEventListener("waiting", function () { if (media && !corps.classList.contains("charge")) corps.classList.add("patiente"); });
  v.addEventListener("seeking", function () { if (media) montre(true); });
  v.addEventListener("seeked", function () { corps.classList.remove("patiente"); if (!v.paused) montre(); });
  v.addEventListener("pause", function () { if (media && !v.ended && !corps.classList.contains("charge")) corps.classList.add("pause"); montre(true); });
  /* Filet : une video qui avance n'est jamais cachee par l'accueil ni par le chargement. */
  var heureAvant = 0;
  v.addEventListener("timeupdate", function () {
    if (media && !v.paused && !v.seeking && v.currentTime > heureAvant && heureAvant > 0) { corps.classList.remove("attente"); lit(); }
    heureAvant = v.currentTime;
  });

  /* Un saut demande 1 a 4 s a une vieille cle. L'apercu du site y est deja : il envoie son image,
     montree jusqu'a celle de la video. */
  function imageDuSaut(m, vue) {
    if (!media || !v.seeking || Math.abs(v.currentTime - m.temps) > 1.5 || !/^data:image\/(?:jpeg|webp);base64,[\w+\/=]+$/.test(m.image || "")) return;
    var i = $("attente"); i.onload = function () {
      if (v.seeking) { corps.classList.add("fige"); if (vue) vue(); }
    }; i.src = m.image;
  }
  ["seeked", "playing", "emptied", "error"].forEach(function (n) { v.addEventListener(n, function () { corps.classList.remove("fige"); }); });

  /* Images perdues toutes les 5 s. Peu d'images dessinees ici : l'ordinateur envoie le fichier. */
  function mesure(envoie) {
    var avant = null;
    setInterval(function () {
      var q = v.getVideoPlaybackQuality && v.getVideoPlaybackQuality();
      if (!q || !media || v.paused || v.seeking) { avant = null; return; }
      var m = { t: v.currentTime, n: q.totalVideoFrames, p: q.droppedVideoFrames };
      if (avant && m.n >= avant.n && m.t - avant.t > 2) {
        var n = m.n - avant.n;
        envoie({ type: "mesure", perte: n ? Math.round((m.p - avant.p) / n * 100) : 0, origine: n < 5 || !!(navigator.presentation && navigator.presentation.receiver && !v.disableRemotePlayback) });
      }
      avant = m;
    }, 5000);
  }

  var attente = null;
  function avecHls(f) {
    if (window.Hls) return f(window.Hls);
    if (attente) return attente.push(f);
    attente = [f];
    var s = document.createElement("script"); s.src = "/hls.min.js";
    s.onload = s.onerror = function () { var l = attente; attente = null; l.forEach(function (g) { g(window.Hls); }); };
    document.head.appendChild(s);
  }

  /* ── LES APPAREILS DU COMPTE (Luc, 26/12/2026) : le site qui diffuse donne un jeton ; la tele entre
        elle-meme dans la piece du compte (src/index.js, Compte), et y reste si l'ordinateur s'en va.
        Commun au Chromecast et au code. « cast » : l'appareil qui a lance la tele, relie en direct. ── */
  function pieceDuCompte(o) {
    var compte = null, ws = null, essais = 0, relance = 0, manettes = [], pilote = "cast", dernier = 0;
    function dis(m) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); }
    function partout(m) { o.dis(m); dis(m); }
    function entre() {
      clearTimeout(relance);
      var moi = ws = new WebSocket(location.origin.replace(/^http/, "ws") + "/compte?moi=" + o.moi, ["aniscroll", compte.jeton]);
      moi.onopen = function () { essais = 0; };
      moi.onmessage = function (e) { if (e.data !== "pong") commande(JSON.parse(e.data)); };
      moi.onclose = function (e) {
        if (moi !== ws) return;
        ws = null; manettes = []; main("cast");
        if (e.code === 4401) o.dis({ type: "compte-refuse" }); // fini, ou cle changee : le site en donne un neuf
        if (e.code === 4401 || e.code === 4410) { compte = null; return; }
        relance = setTimeout(entre, Math.min(60000, 1000 * Math.pow(2, essais++)));
      };
    }
    function rejoins(m) {
      var j = typeof m.jeton === "string" ? m.jeton : "";
      if (j === (compte ? compte.jeton : "")) return;
      clearTimeout(relance);
      if (ws) { var p = ws; dis({ type: "fin" }); ws = null; p.close(); }
      manettes = []; compte = j ? { jeton: j, nom: String(m.nom || "").slice(0, 60) } : null; main("cast");
      if (compte) entre();
    }
    setInterval(function () { if (ws && ws.readyState === 1) ws.send("ping"); }, 40000);
    /* Un seul appareil enchaine les episodes et passe l'intro : le dernier dont on s'est servi. */
    function main(qui) {
      if (qui === pilote) return;
      pilote = qui; o.dis({ type: "pilote", toi: qui === "cast" }); dis({ type: "pilote", id: qui });
    }
    function sansPilote() { return o.hote() ? "cast" : manettes[0] || "cast"; }
    function parti() { if (pilote === "cast") main(sansPilote()); }
    function episode() { return { type: "episode", media: media, piste: media.piste == null ? -1 : media.piste, segments: morceaux, nom: compte ? compte.nom : "", temps: Math.max(v.currentTime, o.depart ? o.depart() : 0) }; }
    function etat(plus) {
      // Avant le depart, l'heure est celle d'avant : `episode` a deja tout dit. `pret` : le code le sait mieux.
      if (!media || !manettes.length || (corps.classList.contains("charge") && !(o.pret && o.pret()))) return;
      dernier = Date.now();
      var son = o.son(), e = { type: "etat", url: media.url, lecture: !v.paused && !v.ended, temps: v.currentTime, duree: dureeDe(), volume: son.volume, muet: son.muet, vitesse: v.playbackRate };
      for (var k in plus) e[k] = plus[k];
      dis(e);
    }
    ["play", "pause", "seeking", "seeked", "durationchange", "ratechange", "volumechange", "playing"].forEach(function (n) { v.addEventListener(n, function () { setTimeout(etat, 0); }); });
    v.addEventListener("ended", function () { etat({ fini: true }); });
    setInterval(function () { if (!v.paused && Date.now() - dernier > 15000) etat(); }, 3000);
    function commande(m) {
      if (m.type === "manette-la") {
        if (manettes.indexOf(m.de) < 0) manettes.push(m.de);
        parti();
        o.presente(); dis({ type: "pilote", id: pilote });
        if (media) { dis(episode()); etat(); } else dis({ type: "libre", nom: compte ? compte.nom : "" });
        return;
      }
      if (m.type === "manette-partie") { manettes = manettes.filter(function (x) { return x !== m.de; }); if (pilote === m.de) main(sansPilote()); return; }
      if (m.type === "segments") { segments(m); return partout({ type: "segments", episode: m.episode, server: m.server, segments: m.segments }); }
      if (m.type === "infos") return infos(m);
      if (m.type === "image") return imageDuSaut(m);
      if (m.type === "quitte") { dis({ type: "fin" }); return o.quitte(); }
      if (["charge", "sous-titres", "bascule", "va", "volume", "muet", "vitesse"].indexOf(m.type) < 0) return;
      main(m.de);
      if (m.type === "sous-titres") { sousTitres(m); partout({ type: "piste", piste: m.piste }); }
      else if (m.type === "va") { v.currentTime = m.temps; montre(); }
      else if (m.type === "vitesse") v.playbackRate = Math.min(2, Math.max(0.5, +m.vitesse || 1));
      else o.agis(m);
    }
    return { dis: dis, partout: partout, main: main, parti: parti, episode: episode, etat: etat, rejoins: rejoins, compte: function () { return compte; } };
  }

  if (CAST) return recepteurGoogle();
  return parCode();

  /* ══ 1. Chromecast ══ */
  function recepteurGoogle() {
    corps.classList.add("lie"); intro(); avecHls(function () {});
    var s = document.createElement("script");
    s.src = "https://www.gstatic.com/cast/sdk/libs/caf_receiver/v3/cast_receiver_framework.js";
    s.onload = function () {
      var f = cast.framework, ctx = f.CastReceiverContext.getInstance(), pm = ctx.getPlayerManager();
      var CANAL = "urn:x-cast:com.aniscroll.tele";
      /* ── NOTRE LECTEUR HLS, a la place de celui de Google (26/12/2026) : il garde ce qui est passe,
         se place dans ce qui est deja charge sans rien redemander, et attend entre deux refus de
         megaplay. Google ne voit qu'un fichier simple ; quand il le donne a la balise, on y branche hls.js. ── */
      var src = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "src"), hls = null, voulu = null, erreurHls = "";
      function allege() { if (hls && hls.levels && hls.levels.length > 1 && !hls.autoLevelEnabled) hls.loadLevel = -1; }
      function coupeHls() { if (hls) { hls.destroy(); hls = null; } }
      Object.defineProperty(v, "src", {
        configurable: true,
        get: function () { return src.get.call(v); },
        set: function (u) {
          if (voulu && u === voulu.adresse) { var q = voulu; coupeHls(); return void setTimeout(function () { if (voulu === q) branche(q); }, 0); }
          if (!/^blob:/.test(u)) coupeHls();
          src.set.call(v, u);
        }
      });
      function branche(q) {
        avecHls(function (Hls) {
          if (voulu !== q) return;
          function Listes(c) {
            var l = new Hls.DefaultConfig.loader(c), load = l.load.bind(l);
            l.load = function (x, r, s) {
              var ok = s.onSuccess;
              s.onSuccess = function (d, a, b, n) { if (typeof d.data === "string") d.data = recrit(d.data); ok(d, a, b, n); };
              load(x, r, s);
            };
            return l;
          }
          var debit = debitDeDepart(), reprises = 0;
          var patience = { maxTimeToFirstByteMs: 12000, maxLoadTimeMs: 60000, timeoutRetry: { maxNumRetry: 2, retryDelayMs: 0, maxRetryDelayMs: 0 }, errorRetry: { maxNumRetry: 7, retryDelayMs: 350, maxRetryDelayMs: 3000, backoff: "exponential" } };
          var reglages = { startPosition: q.temps > 0 ? q.temps : -1, maxBufferLength: 30, maxMaxBufferLength: 40, backBufferLength: 30, abrEwmaDefaultEstimate: debit, abrEwmaDefaultEstimateMax: 2e7, testBandwidth: false, enableWorker: true, progressive: true, calme: 7, pLoader: Listes, fragLoadPolicy: { default: patience }, subtitleTrackController: undefined, subtitleStreamController: undefined, timelineController: undefined };
          for (var k in q.essai) reglages[k] = q.essai[k]; // chrono.mjs compare des reglages
          hls = new Hls(reglages);
          /* La meilleure image, tenue : l'estimation de debit se trompe sur les morceaux lus au fil de l'eau.
             L'automatique ne reprend que si l'image a manque (`allege`). */
          if (debit > 1e6) hls.on(Hls.Events.MANIFEST_PARSED, function () { hls.loadLevel = hls.levels.length - 1; });
          /* Preparer la suite pendant les premieres secondes fige l'image : l'avance vient ensuite. */
          if (reglages.calme) { var plein = reglages.maxBufferLength; hls.config.maxBufferLength = reglages.calme; v.addEventListener("playing", function apres() { v.removeEventListener("playing", apres); setTimeout(function () { if (moi === hls) hls.config.maxBufferLength = plein; }, 3500); }); }
          var moi = hls;
          hls.on(Hls.Events.ERROR, function (_, d) {
            if (d.fatal || d.details !== "bufferStalledError") erreurHls = d.details + (d.response ? " " + d.response.code : "");
            if (!d.fatal || moi !== hls) return;
            if (d.type === "mediaError" && reprises++ < 2) return hls.recoverMediaError();
            coupeHls(); src.set.call(v, "data:video/mp4,"); // Google voit l'echec, le site change de lecteur
          });
          /* La nouvelle source annule une lecture deja demandee : on la redemande. */
          var jouait = !v.paused;
          hls.loadSource(q.url); hls.attachMedia(v);
          if (jouait) { var p = v.play(); if (p && p.catch) p.catch(function () {}); }
        });
      }
      function debitDeDepart() { var f = 0; try { f = +localStorage.getItem("figee") || 0; } catch (e) { f = 0; } return Date.now() - f < 864e5 ? 7e5 : 2e7; }
      /* Megaplay annonce un niveau H.264 5.0 : un vieux Chromecast le refuse sans essayer, alors
         que l'image (1080p, 2 Mbit/s) tient dans le 4.1. On annonce 4.1. */
      function recrit(t) { return unePiste(t).replace(/avc1\.6400(32|33|34)/gi, "avc1.640029"); }
      pm.setMediaElement(v);
      /* On part dans la meilleure image (une seconde de plus que le 480p, mesure le 26/12/2026),
         sauf si l'image s'est figee ici depuis moins d'un jour : depart leger, puis elle monte. */
      function langueSon() { return media && { fr: /^f/i, ja: /^j/i }[media.audioLang]; }
      /* Une seule piste son, la bonne : la choisir une fois la video partie relance tout, et la tele
         repartait de 0:01 (frembed, 26/12/2026). Les sous-titres du flux sont les notres, en double. */
      function unePiste(t) {
        if (!/#EXT-X-STREAM-INF/.test(t)) return t;
        var g = langueSon(), l = t.split("\n"), son = /TYPE=AUDIO/;
        function bonne(x) { var m = /LANGUAGE="([^"]*)"/.exec(x); return !!g && !!m && g.test(m[1]); }
        var la = l.some(function (x) { return son.test(x) && bonne(x); });
        return l.filter(function (x) { return !/^#EXT-X-MEDIA:.*TYPE=SUBTITLES/.test(x) && !(la && son.test(x) && !bonne(x)); })
          .map(function (x) { return x.replace(/,SUBTITLES="[^"]*"/, ""); }).join("\n");
      }
      function lecture() {
        var c = new f.PlaybackConfig(), debit = debitDeDepart();
        c.initialBandwidth = debit;
        c.shakaConfig = { abr: { defaultBandwidthEstimate: debit }, streaming: { bufferingGoal: 30, retryParameters: { maxAttempts: 5, baseDelay: 700, backoffFactor: 1.6 } } };
        /* Megaplay refuse par moments (429, trop de demandes) : deux essais de plus. Pas davantage :
           quand la tele abandonne, le site passe a un autre lecteur, a la meme seconde. */
        c.segmentRequestRetryLimit = 5;
        c.manifestHandler = function (t) { return typeof t === "string" ? recrit(t) : t; };
        return c;
      }
      var saut = 0;
      v.addEventListener("seeking", function () { saut = Date.now(); });
      v.addEventListener("waiting", function () {
        if (!media || v.currentTime < 5 || Date.now() - saut < 15000 || corps.classList.contains("charge")) return;
        var t = v.currentTime;
        setTimeout(function () { if (media && !v.paused && v.currentTime === t && Date.now() - saut > 15000) { allege(); try { localStorage.setItem("figee", Date.now()); } catch (x) { /* sans stockage */ } } }, 1500);
      });
      function dis(m) { try { ctx.sendCustomMessage(CANAL, undefined, m); } catch (e) { /* plus personne */ } }
      function presente() {
        var hd = ctx.canDisplayType && ctx.canDisplayType("video/mp4", "avc1.640032", 1920, 1080, 60);
        partout({ type: "sait", natif: !!v.canPlayType("application/vnd.apple.mpegurl"), modele: navigator.userAgent.replace(/^Mozilla\/5\.0 /, "") + (hd ? " · H.264 5.0" : "") });
      }
      mesure(dis);

      /* Le compte (`pieceDuCompte`) : ce qui est propre a Google. */
      var piece = pieceDuCompte({
        moi: "tele-chromecast", dis: dis, presente: presente,
        hote: function () { return !!ctx.getSenders && ctx.getSenders().length > 0; },
        son: function () { var x = ctx.getSystemVolume ? ctx.getSystemVolume() : { level: 1, muted: false }; return { volume: x.level, muet: x.muted }; },
        quitte: function () { setTimeout(function () { ctx.stop(); }, 150); },
        agis: function (m) {
          if (m.type === "charge") lance(m);
          else if (m.type === "bascule") { if (v.paused) pm.play(); else pm.pause(); }
          else if (m.type === "volume") { ctx.setSystemVolumeMuted(false); ctx.setSystemVolumeLevel(Math.min(1, Math.max(0, +m.volume || 0))); }
          else if (m.type === "muet") ctx.setSystemVolumeMuted(!ctx.getSystemVolume().muted);
        }
      });
      var disC = piece.dis, partout = piece.partout, prendsLaMain = piece.main, episode = piece.episode, etatC = piece.etat;
      /** Un episode demande par un appareil du compte : le meme chemin que s'il venait de Google. */
      function lance(m) {
        var x = m.media;
        if (!x || !/^https:\/\//.test(x.url) && !/^http:\/\/localhost/.test(x.url)) return;
        var i = new f.messages.MediaInformation(), q = new f.messages.LoadRequestData(), t = new f.messages.TvShowMediaMetadata();
        t.seriesTitle = x.titre; t.title = x.sousTitre;
        i.contentId = x.url; i.contentUrl = x.url; i.metadata = t; i.streamType = "BUFFERED";
        i.contentType = x.hls && !x.natif ? "application/x-mpegURL" : "video/mp4";
        i.customData = { media: x, piste: m.piste, reglages: m.reglages, compte: true };
        q.media = i; q.autoplay = true; q.currentTime = Math.max(0, +m.temps || 0);
        pm.load(q);
      }

      /* L'heure reelle de l'image, pour l'apercu du site : chaque seconde, et des qu'elle part,
         s'arrete ou saute. `avance` : l'image bouge vraiment (« playing » arrive bien avant). */
      var derniereHeure = -1, avancait = false;
      function heureReelle(avance) { avancait = avance; dis({ type: "heure", t: v.currentTime, avance: avance }); }
      v.addEventListener("timeupdate", function () {
        var t = v.currentTime, bouge = !v.paused && !v.seeking && derniereHeure >= 0 && t > derniereHeure;
        derniereHeure = t;
        if (media && bouge && !avancait) heureReelle(true);
      });
      ["pause", "waiting", "seeking", "seeked", "emptied"].forEach(function (n) { v.addEventListener(n, function () { derniereHeure = -1; if (media) heureReelle(false); }); });
      var tic = -1;
      setInterval(function () { if (media) { var t = v.currentTime; heureReelle(!v.paused && !v.seeking && tic >= 0 && t > tic); tic = t; } }, 1000);
      var o = new f.CastReceiverOptions();
      o.customNamespaces = {}; o.customNamespaces[CANAL] = f.system.MessageType.JSON;
      o.supportedCommands = f.messages.Command.ALL_BASIC_MEDIA | f.messages.Command.PLAYBACK_RATE;
      /* Un episode qui en remplace un autre : Google annonce la fin de l'ANCIEN pendant que le
         nouveau arrive. On remettait alors l'accueil par-dessus la video (26/12/2026). */
      var tour = 0, enCharge = false, debut = 0, images = {};
      ["loadstart", "loadedmetadata", "loadeddata", "canplay", "playing"].forEach(function (n) { v.addEventListener(n, function () { if (!images[n]) images[n] = Math.round(performance.now() - debut); }); });
      function fini() {
        var moi = tour;
        setTimeout(function () {
          if (moi !== tour || enCharge || pm.getPlayerState() !== "IDLE") return;
          chargePiste(null); media = null; couverture(""); lit(); corps.classList.remove("montre"); corps.classList.add("attente");
        }, 500);
      }
      function plages() { var l = []; for (var i = 0; i < v.buffered.length; i++) l.push(Math.round(v.buffered.start(i)) + "-" + Math.round(v.buffered.end(i))); return l.join(); }
      /* Toutes les 5 s : hauteur de l'image / secondes d'avance. */
      var suivi = [];
      setInterval(function () {
        if (!media || corps.classList.contains("charge")) return;
        var a = 0, i; for (i = 0; i < v.buffered.length; i++) if (v.buffered.start(i) <= v.currentTime + 0.5) a = v.buffered.end(i) - v.currentTime;
        suivi.push(v.videoHeight + "/" + Math.round(a)); if (suivi.length > 30) suivi.shift();
      }, 5000);
      /* Chaque arret de l'image de plus de 200 ms, une fois partie : seconde de l'episode + duree. */
      var gels = [], perdues = null, arret = 0, vu = -1;
      setInterval(function () {
        var t = v.currentTime, n = performance.now();
        if (!media || v.paused || v.seeking || corps.classList.contains("charge")) { arret = 0; vu = t; return; }
        if (t !== vu) { if (arret && n - arret > 200 && gels.length < 20) gels.push(t.toFixed(1) + "+" + Math.round(n - arret)); arret = 0; vu = t; } else if (!arret) arret = n;
      }, 50);
      /* Pour tools/tele/chrono.mjs : ce que la tele montre et ce qu'elle a telecharge. */
      function diag() {
        var l = performance.getEntriesByType("resource").filter(function (e) { return e.startTime >= debut - 50; }).slice(-16).map(function (e) {
          return e.name.split("?")[0].split("/").pop().slice(-22) + " " + Math.round(e.startTime - debut) + "+" + Math.round(e.duration);
        });
        var q = v.getVideoPlaybackQuality ? v.getVideoPlaybackQuality() : {};
        dis({ type: "diag", moteur: hls ? "hls" : "google", refus: erreurHls, gels: gels, images_perdues: q.droppedVideoFrames + "/" + q.totalVideoFrames, shaka: window.shaka && shaka.Player && shaka.Player.version, ts: !!window.MediaSource && MediaSource.isTypeSupported('video/mp2t; codecs="avc1.640028,mp4a.40.2"'), ecran: corps.className, media: !!media, sousTitre: affiche, taille: st.style.fontSize, images: images, suivi: suivi, heure: +v.currentTime.toFixed(1), pret: v.readyState, avance: plages(), maintenant: Math.round(performance.now() - debut), reseau: l });
      }
      pm.setMessageInterceptor(f.messages.MessageType.LOAD, function (q) {
        var d = (q.media && q.media.customData) || {};
        regle(d.reglages || {});
        if (d.media) { d.media.piste = d.piste; nouvelEpisode(d.media, d.piste); partout(episode()); }
        if (!d.compte) prendsLaMain("cast");
        tour++; enCharge = true; debut = performance.now(); images = {}; suivi = [];
        pm.setPlaybackConfig(lecture());
        if (hls) hls.stopLoad(); // l'ancien episode ne prend plus de debit au nouveau
        voulu = null; erreurHls = ""; gels = []; perdues = null;
        if (d.media && d.media.hls && !d.media.natif && d.moteur !== "google" && window.MediaSource) {
          voulu = { adresse: location.origin + "/flux.mp4?" + tour, url: d.media.url, temps: q.currentTime || 0, essai: d.essai || {} };
          q.media.contentUrl = voulu.adresse; q.media.contentType = "video/mp4";
          delete q.media.hlsSegmentFormat; delete q.media.hlsVideoSegmentFormat;
        }
        return q;
      });
      pm.addEventListener(f.events.EventType.ERROR, function () { enCharge = false; if (media) disC({ type: "erreur", url: media.url }); fini(); });
      pm.addEventListener(f.events.EventType.PLAYER_LOAD_COMPLETE, function () {
        enCharge = false;
        if (!media || !media.audioLang) return;
        try {
          var a = pm.getAudioTracksManager(), l = a.getTracks(), g = langueSon(), ici = a.getActiveId();
          for (var i = 0; g && i < l.length; i++) if (g.test(l[i].language || "")) { if (l[i].trackId !== ici) a.setActiveById(l[i].trackId); break; }
        } catch (e) { /* une seule piste */ }
      });
      pm.addEventListener(f.events.EventType.MEDIA_FINISHED, fini);
      /* Un saut, etape par etape : pour chrono.mjs. */
      var pas = null;
      function note(n) { if (pas && pas[n] === undefined) pas[n] = Math.round(performance.now() - pas.a); }
      ["seeking", "seeked", "canplay", "playing", "waiting"].forEach(function (n) { v.addEventListener(n, function () { note(n); }); });
      setInterval(function () { if (!pas || pas.fini || v.seeking || pas.seeking === undefined) return; if (pas.la === undefined) pas.la = v.currentTime; else if (v.currentTime > pas.la) { note("fini"); dis({ type: "saut", pas: pas }); } }, 20);
      pm.setMessageInterceptor(f.messages.MessageType.SEEK, function (q) { pas = { a: performance.now(), via: "google" }; return q; });
      ctx.addCustomMessageListener(CANAL, function (e) {
        var m = e.data || {};
        if (m.type === "compte") return piece.rejoins(m);
        if (m.type === "va" || m.type === "sous-titres") prendsLaMain("cast");
        if (m.type === "va") { pas = { a: performance.now(), via: "direct" }; v.currentTime = m.temps; return; }
        if (m.type === "qui") { regle(m.reglages || {}); return presente(); }
        if (m.type === "diag") return diag();
        if (m.type === "segments") { segments(m); return disC(m); }
        if (m.type === "infos") return infos(m);
        if (m.type === "image") { note("recue"); return imageDuSaut(m, function () { note("image"); }); }
        if (m.type === "sous-titres") { sousTitres(m); disC({ type: "piste", piste: m.piste }); }
      });
      /* Google ferme la page (`stop(11)`) des que le dernier ordinateur s'en va. Dans la piece d'un compte,
         un autre appareil la commande encore : elle reste. « Arreter » passe ailleurs et coupe toujours. */
      var arrete = ctx.stop;
      ctx.stop = function (raison) { if (raison === 11 && piece.compte() && media) return; return arrete.apply(ctx, arguments); };
      var S = f.system && f.system.EventType || {};
      if (ctx.addEventListener) {
        ctx.addEventListener(S.SENDER_DISCONNECTED, function () { piece.parti(); });
        ctx.addEventListener(S.SYSTEM_VOLUME_CHANGED, function () { etatC(); });
        ctx.addEventListener(S.SHUTDOWN, function () { disC({ type: "fin" }); });
      }
      /* Les cles Chromecast d'avant Google TV convertissent les morceaux .ts trop lentement avec Shaka,
         et il y part toujours en 1080p : 17 s avant l'image, contre 2,6 s avec l'ancien lecteur de
         Google (Chromecast 2, 26/12/2026). Google l'arrete un jour : les appareils recents ont Shaka. */
      o.useShakaForHls = /Android/.test(navigator.userAgent);
      o.playbackConfig = lecture();
      /* La pause tient : Google fermait la page au bout de quelques minutes. Sans episode, on rend la tele. */
      o.disableIdleTimeout = true;
      var libre = 0;
      setInterval(function () { libre = media || enCharge ? 0 : libre + 1; if (libre > 20) { disC({ type: "fin" }); ctx.stop(); } }, 30000);
      ctx.start(o);
    };
    document.head.appendChild(s);
  }

  /* ══ 2. Toute autre tele : un code ══ */
  function parCode() {
    var natif = v.canPlayType("application/vnd.apple.mpegurl");
    if (!window.WebSocket || !window.Promise || !(window.MediaSource || natif)) { $("t1").textContent = T.vieux; $("t2").textContent = ""; $("code").style.display = "none"; return; }
    /* Anizone ne se lit que par le lecteur HLS de la tele (playlist au son separe). LG avant
       webOS 4 (Chromium 53) le lit sans le son : autant dire non. */
    var lg = /Web0S/i.test(navigator.userAgent) && /Chrome\/(\d+)/.exec(navigator.userAgent);
    var saitNatif = !!natif && !(lg && +lg[1] < 53);
    /* « Par l'ordinateur » : Chrome dessine cette page chez lui et en envoie l'image et le son
       au Chromecast. Personne ne voit l'ecran pour lire le code : on le donne a la page du site. */
    var pres = navigator.presentation && navigator.presentation.receiver, dernierCode = "";
    function donneCode() {
      if (!pres || !dernierCode) return;
      pres.connectionList.then(function (l) { l.connections.forEach(function (c) { if (c.state === "connected") c.send(JSON.stringify({ code: dernierCode })); }); });
    }
    if (pres) pres.connectionList.then(function (l) {
      function suis(c) { c.onconnect = donneCode; donneCode(); }
      l.connections.forEach(suis);
      l.onconnectionavailable = function (e) { suis(e.connection); };
    });
    if (pres) mesure(dis);
    var hote = false, piece = pieceDuCompte({
      moi: "tele-code-navigateur", dis: dis, presente: function () { piece.dis({ type: "sait", natif: saitNatif }); },
      hote: function () { return hote; },
      depart: function () { return depart; }, pret: function () { return dureeDe() > 0 && v.currentTime >= depart - 1.5; },
      son: function () { return { volume: v.volume, muet: v.muted }; },
      quitte: function () { dis({ type: "fin" }); var p = ws; setTimeout(function () { demandeCode(); if (p) p.close(); }, 150); },
      agis: recois
    });
    var hls = null, ws = null, salon = null, minuteur = 0, essais = 0, dernier = 0, muetForce = false, fini = false, depart = 0, pauseVoulue = false, veille = 0, bloquee = false;

    function range(s) { try { if (s) sessionStorage.setItem("salon", JSON.stringify(s)); else sessionStorage.removeItem("salon"); } catch (e) { /* tele sans stockage */ } }
    try { salon = JSON.parse(sessionStorage.getItem("salon")); } catch (e) { salon = null; }

    function dis(m) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); }
    /* A chaque changement, et toutes les 15 s : le telephone prolonge l'heure tout seul. */
    function etat(plus) {
      // Tant que l'episode n'est pas a sa seconde de depart, son heure est fausse : on la tait.
      if (!media || v.currentTime < depart - 1.5) return;
      depart = 0; dernier = Date.now();
      var e = { type: "etat", url: media.url, lecture: !v.paused && !v.ended, temps: v.currentTime, duree: isFinite(v.duration) ? v.duration : 0, volume: v.volume, muet: v.muted, vitesse: v.playbackRate };
      for (var k in plus) e[k] = plus[k];
      dis(e);
    }
    ["play", "pause", "seeked", "durationchange", "volumechange", "ratechange", "playing"].forEach(function (n) { v.addEventListener(n, function () { etat(); }); });
    v.addEventListener("ended", function () { if (!fini) { fini = true; etat({ fini: true }); } });
    v.addEventListener("error", function () { if (media && v.getAttribute("src")) casse(); });
    setInterval(function () { if (Date.now() - dernier > 15000 && !v.paused) etat(); }, 3000);
    function casse() { dit("etat", ""); lit(); piece.partout({ type: "erreur", url: media && media.url }); }

    /* Un onglet oublie garde l'ancienne page, qui ne connait pas les nouveautes (27/12/2026) : avant
       chaque nouveau code, on regarde si une autre est en ligne. Une seule fois par version. */
    var maVersion = (/tele\.js\?v=(\d+)/.exec((document.querySelector('script[src*="tele.js"]') || {}).src || "") || [])[1];
    function aJour(suite) {
      var x = new XMLHttpRequest();
      x.open("GET", "/?frais=" + Date.now()); x.timeout = 4000;
      x.onload = function () {
        var n = (/tele\.js\?v=(\d+)/.exec(x.responseText) || [])[1], deja = null;
        try { deja = sessionStorage.getItem("version"); } catch (e) { deja = n; }
        if (!maVersion || !n || n === maVersion || n === deja) return suite();
        try { sessionStorage.setItem("version", n); } catch (e) { return suite(); }
        location.reload();
      };
      x.onerror = x.ontimeout = suite; x.send();
    }
    function demandeCode() { clearTimeout(minuteur); ws = null; if (pres) return codeNeuf(); aJour(codeNeuf); }
    function codeNeuf() {
      salon = null; range(null); media = null; vide(); hote = false; piece.rejoins({});
      corps.className = "attente"; dit("etat", ""); dit("son", "");
      var x = new XMLHttpRequest();
      x.open("POST", "/api/code");
      x.onload = function () {
        var r = null; try { r = JSON.parse(x.responseText); } catch (e) { r = null; }
        if (!r || !r.code) return rate();
        salon = r; range(r); dernierCode = r.code; $("t2").textContent = T.t2; $("code").textContent = r.code.substr(0, 3) + " " + r.code.substr(3);
        ouvre();
      };
      x.onerror = rate; x.send();
    }
    function rate() { $("t2").textContent = T.panne; minuteur = setTimeout(demandeCode, 15000); }

    function ouvre() {
      var moi = ws = new WebSocket(location.origin.replace(/^http/, "ws") + "/ws?role=tele&code=" + salon.code + "&cle=" + salon.cle);
      ws.onopen = function () { essais = 0; donneCode(); };
      ws.onmessage = function (e) { if (e.data !== "pong") direct(JSON.parse(e.data)); };
      ws.onclose = function (e) {
        if (moi !== ws) return;
        if (e.code === 4404 || e.code === 4411) return demandeCode();
        if (e.code === 4410) return; // un autre onglet a repris la place
        if (media) dit("etat", T.perdu);
        minuteur = setTimeout(ouvre, Math.min(15000, 1000 * Math.pow(2, essais++)));
      };
    }
    setInterval(function () { if (ws && ws.readyState === 1) ws.send("ping"); }, 40000);

    /** L'appareil qui a entre le code. Ce qu'il fait se voit aussi sur ceux du compte. */
    function direct(m) {
      if (m.type === "compte") return piece.rejoins(m);
      if (m.type === "manette-partie") { hote = false; return piece.parti(); }
      if (m.type !== "bonjour") hote = true;
      if (["charge", "sous-titres", "bascule", "va", "volume", "muet", "vitesse"].indexOf(m.type) >= 0) piece.main("cast");
      recois(m);
      if (m.type === "segments") piece.dis(m);
      if (m.type === "sous-titres") piece.dis({ type: "piste", piste: m.piste });
    }
    function recois(m) {
      if (m.type === "apparie" || m.type === "manette-la" || (m.type === "bonjour" && m.apparie)) { corps.classList.add("lie"); intro(); dernierCode = ""; dis({ type: "sait", natif: saitNatif }); if (media) { dit("etat", ""); dis(piece.episode()); etat(); } }
      else if (m.type === "charge") { regle(m.reglages || {}); joue(m.media, m.temps || 0, m.piste); }
      else if (m.type === "segments") segments(m);
      else if (m.type === "infos") infos(m);
      else if (m.type === "sous-titres") sousTitres(m);
      else if (m.type === "bascule") basculeIci();
      else if (m.type === "va") { v.currentTime = m.temps; montre(); }
      else if (m.type === "volume") { v.muted = false; v.volume = Math.min(1, Math.max(0, m.volume)); }
      else if (m.type === "muet") v.muted = !v.muted;
      else if (m.type === "vitesse") v.playbackRate = m.vitesse;
    }
    function vide() { if (hls) { hls.destroy(); hls = null; } v.pause(); v.removeAttribute("src"); v.load(); }
    function joue(m, temps, piste) {
      // Seulement une video en https : la page ne va jamais ailleurs.
      if (!m || !/^https:\/\//.test(m.url) && !/^http:\/\/localhost/.test(m.url)) return;
      vide(); fini = false; depart = temps; m.pistes = m.pistes || []; m.piste = piste; pauseVoulue = false; nouvelEpisode(m, piste); piece.partout(piece.episode()); surveille();
      function part() { if (temps > 0 && Math.abs(v.currentTime - temps) > 1) v.currentTime = temps; lance(); }
      if (!m.hls || m.natif || (natif && !window.MediaSource)) { v.src = m.url; v.addEventListener("loadedmetadata", function une() { v.removeEventListener("loadedmetadata", une); part(); }); return; }
      avecHls(function (Hls) {
        if (media !== m) return;
        if (!Hls || !Hls.isSupported()) return casse();
        var reprises = 0;
        hls = new Hls({ startPosition: temps > 0 ? temps : -1, renderTextTracksNatively: false, maxBufferLength: 30, maxMaxBufferLength: 60, backBufferLength: 15, capLevelToPlayerSize: true, enableWorker: true });
        hls.on(Hls.Events.MANIFEST_PARSED, lance);
        /* La piste « Forced » du flux (frembed) s'affichait en double, au style de Chrome : sur fond noir. */
        hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, function () { hls.subtitleDisplay = false; hls.subtitleTrack = -1; });
        hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, function (_, d) {
          var g = { fr: /^f/i, ja: /^j/i }[m.audioLang];
          for (var i = 0; g && i < d.audioTracks.length; i++) if (g.test(d.audioTracks[i].lang || d.audioTracks[i].name || "")) { hls.audioTrack = i; break; }
        });
        hls.on(Hls.Events.ERROR, function (_, d) {
          if (!d.fatal) return;
          if (d.type === "mediaError" && reprises++ < 2) hls.recoverMediaError(); else casse();
        });
        hls.loadSource(m.url); hls.attachMedia(v);
      });
    }
    function basculeIci() { if (v.paused || !v.readyState || bloquee) lance(); else { pauseVoulue = true; v.pause(); } }
    /* Onglet cache, jamais clique : Chrome ne charge pas la video, ou l'arrete (27/12/2026, Luc : pas de
       barre sur le telephone). On le dit aux telecommandes ; elle part des que l'onglet se montre. */
    function surveille() {
      clearTimeout(veille);
      var de = v.currentTime, clique = navigator.userActivation && navigator.userActivation.hasBeenActive;
      // Deja cliquee : Chrome la laisse jouer, elle ne fait que charger.
      if (!clique) veille = setTimeout(function () { if (media && document.hidden && !pauseVoulue && (v.paused || Math.abs(v.currentTime - de) < 0.5 || v.currentTime <= depart)) { bloquee = true; piece.partout({ type: "bloque" }); } }, 5000);
    }
    v.addEventListener("timeupdate", function () { if (!v.paused && v.currentTime > depart + 0.1) bloquee = false; });
    v.addEventListener("pause", function () { if (document.hidden && !v.ended) surveille(); });
    document.addEventListener("visibilitychange", function () { if (!document.hidden && media && (v.paused || bloquee) && v.readyState && !v.ended && !pauseVoulue) lance(); });
    function lance() {
      pauseVoulue = false; surveille();
      var p = v.play();
      if (p && p.catch) p.catch(function (e) {
        // Le navigateur veut un appui avant le son : l'image part muette, et on le dit.
        if (!e || e.name !== "NotAllowedError" || v.muted) return;
        muetForce = true; v.muted = true; dit("son", T.ok); v.play().catch(function () {});
      });
    }
    /* La telecommande de la tele marche aussi. */
    document.addEventListener("keydown", function (e) {
      if (muetForce) { muetForce = false; v.muted = false; dit("son", ""); return; }
      if (!media) return;
      var k = e.keyCode;
      if (k === 13 || k === 32 || k === 415 || k === 19 || k === 10252) basculeIci();
      else if (k === 37 || k === 412) v.currentTime = Math.max(0, v.currentTime - 10);
      else if (k === 39 || k === 417) v.currentTime += 10;
      else return;
      e.preventDefault(); montre();
    });
    document.addEventListener("click", function () { if (muetForce) { muetForce = false; v.muted = false; dit("son", ""); } });

    if (salon && salon.code) { $("code").textContent = salon.code.substr(0, 3) + " " + salon.code.substr(3); ouvre(); } else demandeCode();
  }
})();
