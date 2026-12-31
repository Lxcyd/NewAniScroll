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

AIRE, LMAX, HMAX = .128, 78, 31  # la meme regle que la maquette, en % de la largeur de la tuile
MAJ = {"horreur": 1, "sport": 1}

def police(nom):
    p = f"{SRC}/polices/{nom.replace(' ', '')}.ttf"
    if not os.path.exists(p):
        for g in ("ital,wght@1,900", "wght@700", None) if nom == "Barlow Condensed" else ("wght@700", None):
            try:
                u = "https://fonts.googleapis.com/css2?family=" + nom.replace(" ", "+") + (":" + g if g else "")
                css = urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "curl/8"}), timeout=20).read().decode()
                open(p, "wb").write(urllib.request.urlopen(re.search(r"url\((https:[^)]+)\)", css)[1], timeout=20).read()); break
            except urllib.error.HTTPError: continue
    return p

def trace(ligne, nom):
    import uharfbuzz as hb
    from fontTools.ttLib import TTFont
    from fontTools.pens.svgPathPen import SVGPathPen
    from fontTools.pens.transformPen import TransformPen
    p = police(nom); f = hb.Font(hb.Face(hb.Blob.from_file_path(p))); b = hb.Buffer(); b.add_str(ligne); b.guess_segment_properties(); hb.shape(f, b, {"liga": False})
    t = TTFont(p); gs = t.getGlyphSet(); o = t.getGlyphOrder(); k = 1000 / t["head"].unitsPerEm; pen = SVGPathPen(gs, lambda v: f"{v:.0f}"); x = 0
    for i, q in zip(b.glyph_infos, b.glyph_positions):
        if i.codepoint == 0: print("GLYPHE ABSENT", ligne, nom)
        gs[o[i.codepoint]].draw(TransformPen(pen, (k, 0, 0, -k, (x + q.x_offset) * k, -q.y_offset * k))); x += q.x_advance
    return pen.getCommands(), x * k

def lignes(t):
    m = t.replace("-", "-\0").replace("\0", " \0").split(" "); best = [t]; d = 1e9
    j = lambda a: " ".join(a).replace("- \0", "-").replace("\0", "")
    for i in range(1, len(m)):
        u, v = j(m[:i]), j(m[i:])
        if max(len(u), len(v)) < d: d = max(len(u), len(v)); best = [u, v]
    return best

def masse(svg):
    """L'encre d'un dessin : cadre et centre de masse, en unites du dessin."""
    vb = [float(v) for v in re.search(r'viewBox="([^"]+)"', svg)[1].split()]
    a = np.asarray(Image.open(io.BytesIO(subprocess.run(["rsvg-convert", "-w", "1200"], input=svg.encode(), capture_output=True, check=True).stdout)).split()[3]).astype(float); a[a < 20] = 0
    k = vb[2] / a.shape[1]; ys, xs = np.nonzero(a); s = a.sum(); yy, xx = np.indices(a.shape)
    return [vb[0] + xs.min() * k, vb[1] + ys.min() * k, vb[0] + (xs.max() + 1) * k, vb[1] + (ys.max() + 1) * k], (vb[0] + ((xx + .5) * a).sum() / s * k, vb[1] + ((yy + .5) * a).sum() / s * k)

def compose(ls, nom, epais):
    t = [trace(l, nom) for l in ls]; W = max(w for _, w in t)
    tr = f' stroke="#fff" stroke-width="{epais}" paint-order="stroke"' if epais else ""
    corps = "".join(f'<path transform="translate({(W - w) / 2:.0f} {i * 1060})" d="{d}"/>' for i, (d, w) in enumerate(t))
    mk = lambda x0, y0, x1, y1: f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x0:.0f} {y0:.0f} {x1 - x0:.0f} {y1 - y0:.0f}" width="{x1 - x0:.0f}" height="{y1 - y0:.0f}"><g fill="#fff"{tr}>{corps}</g></svg>'
    b, c = masse(mk(-600, -1600, W + 600, len(ls) * 1060 + 700)); m = 8
    b = [b[0] - m, b[1] - m, b[2] + m, b[3] + m]
    return mk(*b), b, c

def dessine(cle, texte, nom, suff):
    if cle in MAJ: texte = texte.upper()
    ep = 22 if cle == "horreur" else 0
    svg, b, c = compose([texte], nom, ep); ar = (b[2] - b[0]) / (b[3] - b[1]); deux = False
    if (ar > 7.6 and " " in texte) or (re.search(r"-|^Années", texte) and ar > 4.5):
        svg, b, c = compose(lignes(texte), nom, ep); ar = (b[2] - b[0]) / (b[3] - b[1]); deux = True
    w = min(min(math.sqrt(AIRE * ar) * 100, 90, HMAX * ar) * (1.18 if deux else .92), 30 * (b[2] - b[0]) / 1000, 92)
    f = f"n/{cle}{suff}.svg"; open(f"{OUT}/{f}", "w").write(svg)
    if len(svg) > 60000:  # une police « usee » a des milliers de points : l'image est plus legere
        os.remove(f"{OUT}/{f}"); f = f[:-3] + "webp"
        png = subprocess.run(["rsvg-convert", "-w", "1100"], input=svg.encode(), capture_output=True, check=True).stdout
        subprocess.run(["magick", "png:-", "-quality", "88", f"{OUT}/{f}"], input=png, check=True)
    return [f, round(ar, 3), round(w, 2), round(-(c[0] - (b[0] + b[2]) / 2) / (b[2] - b[0]) * 100, 2), round(-(c[1] - (b[1] + b[3]) / 2) / (b[3] - b[1]) * 100, 2)]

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
