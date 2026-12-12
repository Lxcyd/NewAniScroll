"""Lit les images de `FRAMES=<dossier>` (clic-video.mjs) : couleur moyenne du lecteur et
de la bande d'ambiance juste au-dessus, a chaque image. Un saut se voit dans la colonne « ecart ».
Usage : python tools/browser-check/frames-lumiere.py <dossier>"""
import json, sys
from pathlib import Path
from PIL import Image, ImageStat

d = Path(sys.argv[1])
x0, y0, x1, y1 = json.loads((d / "lecteur.json").read_text())
moy = lambda im, b: [round(v) for v in ImageStat.Stat(im.crop(b)).mean]
avant = None
for f in sorted(d.glob("*.jpg")):
    im = Image.open(f).convert("RGB")
    w, h = im.size
    lecteur = moy(im, (int(x0 * w) + 4, int(y0 * h) + 4, int(x1 * w) - 4, int(y1 * h) - 4))
    halo = moy(im, (int(x0 * w) + 20, int(y0 * h) - 12, int(x1 * w) - 20, int(y0 * h) - 2))
    ecart = 0 if avant is None else max(abs(a - b) for a, b in zip(halo, avant))
    print(f"{int(f.stem):5d} ms  lecteur {str(lecteur):17s} halo {str(halo):17s} ecart {ecart}")
    avant = halo
