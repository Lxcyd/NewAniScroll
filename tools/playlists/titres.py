"""Les titres dessines des playlists (genres, envies, themes, epoques) : un texte, une police, un SVG blanc.

Partage par fabrique.py et ajoute.py. `prepare(sortie, polices)` d'abord. Il faut uharfbuzz, fonttools, numpy, Pillow, magick
et rsvg-convert ; les polices viennent de Google Fonts.
"""
import io, math, os, re, subprocess, urllib.request
import numpy as np
from PIL import Image

OUT = POLICES = ""
def prepare(sortie, polices):
    global OUT, POLICES
    OUT, POLICES = sortie, polices; os.makedirs(polices, exist_ok=True)

AIRE, LMAX, HMAX = .128, 78, 31  # la meme regle que la maquette, en % de la largeur de la tuile
MAJ = {"horreur": 1, "sport": 1}

def police(nom):
    p = f"{POLICES}/{nom.replace(' ', '')}.ttf"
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
