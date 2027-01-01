"""Fabrique les playlists du site depuis les sources validees par Luc (29/12/2026).

    <venv>/bin/python tools/playlists/fabrique.py <dossier des sources>

Puis ajoute.py : ce script repart de zero et ne connait pas les playlists de univers.json.

Il faut uharfbuzz, fonttools, numpy, Pillow, magick et rsvg-convert. Sorties :
  public/playlists/{t,g}/<cle>.webp   l'image, 640 px (tuile) et 1920 px (ouverte)
  public/playlists/n/<cle>[.en].svg   le titre dessine, ou <cle>.webp pour un vrai logo
  lib/playlists/catalogue.json        noms, phrases, place du titre
  lib/playlists/contenu.json          les animes (rafraichis.mjs met les notes a jour)

LE CENTRE OPTIQUE : un titre n'est pas centre par son cadre mais par sa masse. On mesure ou tombe
l'encre et on decale. Sa taille vient de sa surface, pour qu'un titre long et un court pesent autant.
"""
import base64, contextlib, io, json, math, os, re, subprocess, sys, unicodedata, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image

ICI = os.path.dirname(os.path.abspath(__file__)); REPO = os.path.dirname(os.path.dirname(ICI)); SRC = os.path.abspath(sys.argv[1])
OUT = f"{REPO}/public/playlists"; LIB = f"{REPO}/lib/playlists"
for d in (f"{OUT}/t", f"{OUT}/g", f"{OUT}/n", LIB, f"{SRC}/polices"): os.makedirs(d, exist_ok=True)
EN = json.load(open(f"{ICI}/anglais.json"))
FAM = {"Studios": "studios", "Univers": "univers", "Plateformes": "plateformes", "Genres": "genres", "Envies du moment": "envies", "Thèmes": "themes", "Époques": "epoques"}

# --- la maquette
js = "globalThis.window={};" + open(f"{SRC}/site/listes.js").read() + ";" + open(f"{SRC}/site/logos.js").read() + ";process.stdout.write(JSON.stringify([window.LISTES,window.LOGO,window.CTR]))"
LISTES, LOGO, CTR = json.loads(subprocess.run(["node", "-"], input=js, text=True, capture_output=True, check=True).stdout)

from titres import AIRE, LMAX, HMAX, compose, dessine, police, prepare
prepare(OUT, f"{SRC}/polices")

def logo(cle, var):
    im = Image.open(io.BytesIO(base64.b64decode(LOGO[cle].split(",")[1]))).convert("RGBA"); a = np.asarray(im).copy()
    if var == "b": a[..., :3] = 255
    im = Image.fromarray(a)
    if cle == "pierrot":  # le sigle seul ne se lit pas : son nom dessous, comme dans la maquette
        svg, b, _ = compose(["Studio Pierrot"], "Fredoka", 0); L = 1000
        t = Image.open(io.BytesIO(subprocess.run(["rsvg-convert", "-w", str(L)], input=svg.encode(), capture_output=True, check=True).stdout)).convert("RGBA")
        s = im.resize((370, round(370 * im.height / im.width)), Image.LANCZOS); n = Image.new("RGBA", (L, s.height + 60 + t.height)); n.paste(s, ((L - 370) // 2, 0)); n.paste(t, (0, s.height + 60)); im = n
    ar = im.width / im.height; al = np.asarray(im)[..., 3].astype(float); yy, xx = np.indices(al.shape); s = al.sum()
    dx, dy = ((xx * al).sum() / s / im.width - .5, (yy * al).sum() / s / im.height - .5) if cle == "pierrot" else CTR[cle][1:]
    f = f"n/{cle}.webp"; im.save(f"{OUT}/{f}", quality=92, method=6, alpha_quality=100)
    return [f, round(ar, 3), round(min(math.sqrt(AIRE * ar) * 100, LMAX, HMAX * ar), 2), round(-dx * 100, 2), round(-dy * 100, 2)]

slug = lambda s: re.sub(r"[^a-z0-9]+", "-", unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()).strip("-")
E_ = [(FAM[f], k, v) for f, _, o in LISTES for k, v in o.items()]
with ThreadPoolExecutor(4) as e: list(e.map(police, {v[4][0] for _, k, v in E_ if k not in LOGO} | {"Fredoka"}))

NET = json.load(open(f"{SRC}/net.json")) if os.path.exists(f"{SRC}/net.json") else {}
def une(x):
    fam, k, v = x
    if k in LOGO and len(v) > 5 and v[5]: fr = en = logo(k, v[5][0])
    else:
        fr = dessine(k, v[0], v[4][0], ""); en = fr if EN[k][0] == v[0] else dessine(k, EN[k][0], v[4][0], ".en")
    subprocess.run(["magick", f"{SRC}/site/img/{k}.webp", "-resize", "640x", "-quality", "76", f"{OUT}/t/{k}.webp"], check=True)
    # La grande sort de la source d'origine quand on l'a (net.json : meme cadrage, verifie pixel a pixel).
    net = NET.get(k)
    subprocess.run(["magick", f"{SRC}/{net}" if net else f"{SRC}/site/img/{k}.webp", *(["-resize", "1920x1080^", "-gravity", "center", "-extent", "1920x1080"] if net else []), "-quality", "78", f"{OUT}/g/{k}.webp"], check=True)
    return {"cle": k, "slug": slug(EN[k][0]), "famille": fam, "cadre": [v[1], v[2]], "nom": {"fr": v[0], "en": EN[k][0]}, "phrase": {"fr": v[3], "en": EN[k][1]}, "titre": {"fr": fr, "en": en}}
with ThreadPoolExecutor(4) as e: CAT = list(e.map(une, E_))
assert len({c["slug"] for c in CAT}) == len(CAT), "deux playlists ont la meme adresse"
json.dump(CAT, open(f"{LIB}/catalogue.json", "w"), ensure_ascii=False, indent=0)

os.chdir(SRC); sys.path.insert(0, SRC)
with contextlib.redirect_stdout(io.StringIO()): import build
G, listes = {}, {}
for c in CAT:
    l = json.load(open(f"site/pl/{c['cle']}.json")); listes[c["cle"]] = [m[0] for m in l]
    for m in l:
        s = build.M[m[0]]; G[m[0]] = {"id": m[0], "title": {"romaji": s["title"]["romaji"], "english": s["title"]["english"]}, "cover": s["coverImage"]["large"], "color": s["coverImage"]["color"], "note": s["averageScore"], "pop": s["popularity"], "annee": s["seasonYear"] or s["startDate"]["year"], "eps": s["episodes"], "duree": s["duration"], "format": s["format"], "status": s["status"], "genres": s["genres"][:3]}
json.dump({"listes": listes, "animes": G}, open(f"{LIB}/contenu.json", "w"), ensure_ascii=False, separators=(",", ":"))
print(len(CAT), "playlists,", len(G), "animes")
