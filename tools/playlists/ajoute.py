"""Ajoute des playlists a la suite de leur famille, sans toucher aux autres (31/12/2026).

    <venv>/bin/python tools/playlists/ajoute.py <dossier de cache> [cle ...]

Tout est decrit dans univers.json, themes.json, envies.json et epoques.json : image, recadrage, logo, animes. Il faut numpy, Pillow et rsvg-convert.
Relancable : une playlist deja la est refaite a sa place. Apres fabrique.py, qui repart de zero, le relancer.

  image   adresse d'origine ; « zone » [x, y, taille], en part de l'image, sort le visage de sous le logo
  logo    adresse d'un PNG ou SVG, ou {fr, en} ; « garde » : rectangles du logo a conserver, en part de sa taille
          « clair » : logo noir passe en negatif, illisible sinon sous le voile
  police  a la place du logo (themes, envies) : le nom est dessine avec cette police de Google Fonts, cf. titres.py
  animes  dans l'ordre de sortie ; pour un theme, les plus parlants d'abord
"""
import hashlib, io, json, math, os, subprocess, sys, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image
import titres

ICI = os.path.dirname(os.path.abspath(__file__)); REPO = os.path.dirname(os.path.dirname(ICI))
CACHE = os.path.abspath(sys.argv[1]); SEULES = set(sys.argv[2:]); OUT = f"{REPO}/public/playlists"; LIB = f"{REPO}/lib/playlists"
os.makedirs(CACHE, exist_ok=True)
from titres import AIRE, LMAX, HMAX  # tous les logos pesent autant a l'oeil
titres.prepare(OUT, f"{CACHE}/polices")

def lit(u):
    p = f"{CACHE}/{hashlib.sha1(u.encode()).hexdigest()[:16]}.{u.rsplit('.', 1)[1]}"
    for essai in range(3):
        if os.path.exists(p) and os.path.getsize(p): return p
        try:
            b = urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0"}), timeout=30).read(); open(p, "wb").write(b)
        except OSError:
            if essai == 2: raise
            time.sleep(1 + essai)
    return p

def serre(im):
    a = np.asarray(im)[..., 3] > 12; y, x = np.where(a.any(1))[0], np.where(a.any(0))[0]
    return im.crop((x[0], y[0], x[-1] + 1, y[-1] + 1))

def logo(f, u, garde, clair):
    p = lit(u)
    im = Image.open(io.BytesIO(subprocess.run(["rsvg-convert", "-w", "1400", p], capture_output=True, check=True).stdout) if p.endswith("svg") else p)
    im = serre(im.convert("RGBA"))
    if clair:
        a = np.asarray(im).copy(); a[..., :3] = 255 - a[..., :3]; im = Image.fromarray(a)
    if garde:
        a = np.asarray(im).copy(); h, w = a.shape[:2]; m = np.zeros((h, w), bool)
        for x0, y0, x1, y1 in garde: m[int(y0 * h):int(y1 * h), int(x0 * w):int(x1 * w)] = True
        a[~m] = 0; im = serre(Image.fromarray(a))
    im.thumbnail((640, 336), Image.LANCZOS)  # deux fois sa taille sur une tuile
    al = np.asarray(im)[..., 3].astype(float); yy, xx = np.indices(al.shape); s = al.sum(); ar = im.width / im.height
    dx, dy = ((xx + .5) * al).sum() / s / im.width - .5, ((yy + .5) * al).sum() / s / im.height - .5
    im.save(f"{OUT}/{f}", quality=84, method=6, alpha_quality=90)
    return [f, round(ar, 3), round(min(math.sqrt(AIRE * ar) * 100, LMAX, HMAX * ar), 2), round(-dx * 100, 2), round(-dy * 100, 2)]

def une(p):
    k = p["cle"]; im = Image.open(lit(p["image"])).convert("RGB")
    c = min(im.width / 16, im.height / 9); L, H = c * 16, c * 9; x, y = (im.width - L) / 2, (im.height - H) / 2
    zx, zy, zt = p.get("zone", [0, 0, 1])
    boite = (x + zx * L, y + zy * H, x + (zx + zt) * L, y + (zy + zt) * H)
    for d, w, q in (("t", 640, 76), ("g", 1920, 78)): im.resize((w, w * 9 // 16), Image.LANCZOS, boite, 3).save(f"{OUT}/{d}/{k}.webp", quality=q, method=6)
    if "police" in p:
        fr = titres.dessine(k, p["nom"]["fr"], p["police"], ""); en = fr if p["nom"]["en"] == p["nom"]["fr"] else titres.dessine(k, p["nom"]["en"], p["police"], ".en")
    else:
        l = p["logo"] if isinstance(p["logo"], dict) else {"fr": p["logo"], "en": p["logo"]}
        fr = logo(f"n/{k}.webp", l["fr"], p.get("garde"), p.get("clair")); en = fr if l["en"] == l["fr"] else logo(f"n/{k}.en.webp", l["en"], p.get("garde"), p.get("clair"))
    return {"cle": k, "slug": p["slug"], "famille": p["famille"], "cadre": [50, 30], "nom": p["nom"], "phrase": p["phrase"], "titre": {"fr": fr, "en": en}, "v": hashlib.sha1(open(f"{OUT}/g/{k}.webp", "rb").read()).hexdigest()[:6]}

def anilist(ids):
    Q = "query($i:[Int]){Page(perPage:50){media(id_in:$i,type:ANIME){id title{romaji english} coverImage{extraLarge color} averageScore popularity seasonYear startDate{year} episodes duration format status genres}}}"
    R = {}
    for i in range(0, len(ids), 50):
        for essai in range(4):
            try:
                r = urllib.request.Request("https://graphql.anilist.co", json.dumps({"query": Q, "variables": {"i": ids[i:i + 50]}}).encode(), {"Content-Type": "application/json", "User-Agent": "Mozilla/5.0"})
                l = json.load(urllib.request.urlopen(r, timeout=30))["data"]["Page"]["media"]; break
            except urllib.error.HTTPError as e:
                if essai == 3: raise
                time.sleep(int(e.headers.get("Retry-After") or 5))
        for m in l: R[str(m["id"])] = {"id": m["id"], "title": m["title"], "cover": m["coverImage"]["extraLarge"], "color": m["coverImage"]["color"], "note": m["averageScore"], "pop": m["popularity"], "annee": m["seasonYear"] or m["startDate"]["year"], "eps": m["episodes"], "duree": m["duration"], "format": m["format"], "status": m["status"], "genres": m["genres"][:3]}
        time.sleep(2.1)
    assert set(R) == {str(i) for i in ids}, "AniList ne connait pas tous ces animes"
    return R

P = [p for p in [*json.load(open(f"{ICI}/univers.json")), *json.load(open(f"{ICI}/themes.json")), *json.load(open(f"{ICI}/envies.json")), *json.load(open(f"{ICI}/epoques.json"))] if not SEULES or p["cle"] in SEULES]
with ThreadPoolExecutor(8) as e: N = list(e.map(une, P))
A = anilist(sorted({i for p in P for i in p["animes"]}))
cat = json.load(open(f"{LIB}/catalogue.json")); cont = json.load(open(f"{LIB}/contenu.json"))
for n, p in zip(N, P):
    i = next((i for i, c in enumerate(cat) if c["cle"] == n["cle"]), None)
    if i is not None: cat[i] = n
    else: cat.insert(max(i for i, c in enumerate(cat) if c["famille"] == n["famille"]) + 1, n)
    cont["listes"][n["cle"]] = p["animes"]
cont["animes"].update(A)
# les univers se rangent selon ordre-univers.json (les plus connus d'abord) ; un nouveau, absent de la liste, va a la fin
rang = {k: i for i, k in enumerate(json.load(open(f"{ICI}/ordre-univers.json")))}
suite = iter(sorted((c for c in cat if c["famille"] == "univers"), key=lambda c: rang.get(c["cle"], len(rang))))
cat = [next(suite) if c["famille"] == "univers" else c for c in cat]
for c in cat:  # la couleur moyenne de l'image, qui tient sa place pendant qu'elle arrive
    if "c" not in c or c["cle"] in {n["cle"] for n in N}: c["c"] = "#%02x%02x%02x" % Image.open(f"{OUT}/t/{c['cle']}.webp").convert("RGB").resize((1, 1), Image.BOX).getpixel((0, 0))
# l'ombre des titres blancs : la couleur du sujet (couleurs.json), foncee ; un vrai logo garde l'ombre noire
def fonce(h, k=.62 ** 3):
    lin = lambda v: v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4
    srgb = lambda v: v * 12.92 if v <= .0031308 else 1.055 * v ** (1 / 2.4) - .055
    return "#" + "".join("%02x" % round(srgb(lin(int(h[i:i + 2], 16) / 255) * k) * 255) for i in (1, 3, 5))
OMBRES = json.load(open(f"{ICI}/couleurs.json"))
for c in cat:
    if c["cle"] in OMBRES: c["o"] = fonce(OMBRES[c["cle"]])
assert len({c["slug"] for c in cat}) == len(cat), "deux playlists ont la meme adresse"
json.dump(cat, open(f"{LIB}/catalogue.json", "w"), ensure_ascii=False, indent=0)
json.dump(cont, open(f"{LIB}/contenu.json", "w"), ensure_ascii=False, separators=(",", ":"))
print(len(N), "playlists posees,", len(cat), "en tout,", len(cont["animes"]), "animes")
