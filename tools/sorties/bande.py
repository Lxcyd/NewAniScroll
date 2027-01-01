# Le montage d'une banniere. UNE SEULE REGLE (Luc, 01/01/2027) : l'image va d'un bord a l'autre, les memes ombres a gauche et a droite, jamais de flou.
import numpy as np
from PIL import Image

W, H = 960, 290


def place(w, h, fx, fy, fh):
    """(agrandissement, ou poser le visage dans la largeur) : au plus pres du milieu, et l'image couvre tout sans trop grossir.
    `fx`, `fy` : le visage dans l'image ; `fh` : sa hauteur, en part de celle de l'image."""
    k0 = max(0.86 * H / (fh * h), H / h)

    def mieux(bouts):
        cx = np.arange(0.40, bouts + 0.001, 0.005)
        k = np.maximum(np.maximum(cx * W / (fx * w), (1 - cx) * W / ((1 - fx) * w)), k0)
        i = np.lexsort((np.abs(cx - 0.485), k.round(4)))[0]
        return float(k[i]), float(cx[i])

    k, cx = mieux(0.58)
    # Un visage contre le bord de son image : il se pose un peu plus a droite plutot que de trop grossir.
    return (k, cx) if k * fh * h / H <= 1.45 else mieux(0.64)


def monte(im, fx, fy, fh, fond):
    w, h = im.size
    k, cx = place(w, h, fx, fy, fh)
    im = im.convert("RGB").resize((max(round(w * k), W), max(round(h * k), H)), Image.LANCZOS)
    w, h = im.size
    x, y = min(0, max(W - w, round(W * cx - fx * w))), min(0, max(H - h, round(H * 0.5 - fy * h)))
    o = np.asarray(im.crop((-x, -y, W - x, H - y)), float)
    X = np.arange(W, dtype=float)
    s = lambda a, b: (lambda u: u * u * (3 - 2 * u))(np.clip((X - a) / (b - a), 0, 1))
    # Plus sombre sous le logo et sous la date.
    al = ((0.20 + 0.80 * s(W * 0.20, W * 0.40)) * (0.24 + 0.76 * (1 - s(W * 0.62, W * 0.84))))[None, :, None]
    return Image.fromarray((o * al + np.array(fond) * 255 * (1 - al)).clip(0, 255).astype("uint8"))
