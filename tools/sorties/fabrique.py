"""LES BANNIERES DES SORTIES DE L'ANNEE (docs/COMPOSANTS.md) : des images choisies a la main vers public/sorties et lib/sorties/sorties.json.

Usage : python3 tools/sorties/fabrique.py <dossier de travail> [--moins]
`--moins` : les moins connus, dans autres.json et sans petite banniere (l'accueil ne les montre pas).
Le dossier contient `choix.py` (image, place du visage, logo de chaque titre), `comp.py` (le montage, avec bande.py) et `data.json` (sa sortie).
Les titres deja au depot et absents du dossier y restent ; un titre du dossier remplace le sien.
Ecrit : b/ = fonds 960 x 290, l/ = logos, m/ = petites bannieres 480 x 145 logo compris, pour le bandeau de l'accueil.
"""
import hashlib, io, json, math, os, re, shutil, sys, urllib.request
from PIL import Image, ImageDraw, ImageFont

T = os.path.abspath(sys.argv[1])
MOINS = "--moins" in sys.argv
F = f"lib/sorties/{'autres' if MOINS else 'sorties'}.json"
R = json.load(open(f"{T}/data.json"))
SANS = {  # pas de logo utilisable : le titre est ecrit
    186822: ("The Guy\nShe Was\nInterested In", "Permanent+Marker", "#d8ff4a"),
    197620: ("SEKIRO\nNO DEFEAT", "Cinzel:wght@700", "#ffffff"),
    204738: ("Ruri\nDragon", "Dela+Gothic+One", "#a9c6ff"),
    204579: ("Are You a\nJirai Girl,\nChihara-san?", "Mochiy+Pop+One", "#ffb3cf"),
    216624: ("SSS-CLASS\nREVIVAL HUNTER", "Russo+One", "#ffffff"),
    186741: ("The Kept Man\nof the Princess\nKnight", "Cormorant+Garamond:wght@700", "#ffe3dc"),
    199597: ("KINDERGARTEN\nWARS", "Bangers", "#ffd94a"),
    221222: ("Window\nBetween Us", "Quicksand:wght@700", "#ffffff"),
    194213: ("ghost\nend of night", "Special+Elite", "#ffffff"),
    183960: ("Otherworldly\nMunchkin", "Luckiest+Guy", "#ffdf6b"),
    200578: ("Isshiki-san\nWants to\nKnow Love", "Fredoka:wght@700", "#ffffff"),
    163794: ("THE BOXER", "Anton", "#ffffff"),
    209661: ("Magical\nBuffs", "Luckiest+Guy", "#8fd0ff"),
    213877: ("MURCIÉLAGO", "Cinzel:wght@800", "#ffffff"),
    169102: ("BEAT &\nMOTION", "Archivo+Black", "#ffffff"),
    214368: ("Kusunoki-san", "Mochiy+Pop+One", "#ffc4dc"),
    197095: ("Mercedes and\nthe Waning Moon", "Cinzel:wght@700", "#dfe2ff"),
    189121: ("BanG Dream!\nMyGO!!!!! //\nAve Mujica", "Montserrat:wght@800", "#ffffff"),
    210945: ("The Witch\nand the\nMercenary", "Cormorant+Garamond:wght@700", "#e9e2ff"),
    206798: ("My Sword Saint\nMaster Is\nToo Cute", "Luckiest+Guy", "#9fe9ff"),
    187303: ("GIANT\nOJOSAMA", "Dela+Gothic+One", "#ffffff"),
    194030: ("Gacha Girls\nCorps", "Luckiest+Guy", "#ffd66e"),
    198728: ("Inherit\nthe Winds", "Permanent+Marker", "#ffffff"),
}


QUOI = {"Film": "film", "Film final": "filmFinal", "Saison finale": "finale", "Nouveauté": "nouveau", "Remake": "remake", "Spécial": "special", "Hors-série": "hors", "Étapes 4 à 6": "etapes", "Arc Assassins": "arc", "Suite": "autre"}


def cle(q):
    """« Saison 3 (suite) » -> « suite:3 », une cle de `sorties.quoi` dans locales/."""
    if m := re.fullmatch(r"Saison (\d+)( \(suite\))?", q): return f"{'suite' if m[2] else 'saison'}:{m[1]}"
    if m := re.fullmatch(r"Film (\d)", q): return f"filmN:{m[1]}"
    return QUOI[q]


def police(nom):
    lis = lambda u: urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "Wget/1"}), timeout=20).read()
    return lis(re.search(r"url\((https[^)]+\.ttf)\)", lis(f"https://fonts.googleapis.com/css2?family={nom}").decode())[1])


def titre(tx, nom, c):
    f = ImageFont.truetype(io.BytesIO(police(nom)), 90)
    i = Image.new("RGBA", (1400, 700), (0, 0, 0, 0))
    ImageDraw.Draw(i).multiline_text((700, 350), tx, c, f, "mm", 8, "center")
    i = i.crop(i.getchannel("A").getbbox())
    i.thumbnail((520, 300), Image.LANCZOS)
    return i


Q = """query($ids:[Int]){Page(perPage:50){media(id_in:$ids){id title{english romaji} averageScore popularity startDate{year month day}
relations{edges{relationType node{type averageScore relations{edges{relationType node{type averageScore}}}}}}}}}"""


def anilist(ids):
    b = json.dumps({"query": Q, "variables": {"ids": ids}}).encode()
    r = urllib.request.Request("https://graphql.anilist.co", b, {"Content-Type": "application/json", "User-Agent": "Mozilla/5.0"})
    return json.load(urllib.request.urlopen(r, timeout=30))["data"]["Page"]["media"]


def avant(m):
    """La note de la saison d'avant, sinon de celle encore avant, sinon de la serie."""
    for sorte in ("PREQUEL", "PARENT"):
        l = [e["node"] for e in m["relations"]["edges"] if e["relationType"] == sorte and e["node"]["type"] == "ANIME"]
        for n in l:
            if n["averageScore"]: return n["averageScore"]
        for n in l:
            if "relations" in n and (x := avant(n)): return x


ids = [r["id"] for r in R]
M = {m["id"]: m for k in range(0, len(ids), 50) for m in anilist(ids[k : k + 50])}
for d in "blm": os.makedirs(f"public/sorties/{d}", exist_ok=True)
S = []
for r in R:
    i, m = r["id"], M[r["id"]]
    b = Image.open(f"{T}/site/b/{i}.webp").convert("RGB")
    shutil.copy(f"{T}/site/b/{i}.webp", f"public/sorties/b/{i}.webp")
    l = titre(*SANS[i]) if i in SANS else Image.open(f"{T}/site/l/{i}.webp").convert("RGBA")
    if i in SANS: l.save(f"public/sorties/l/{i}.webp", quality=90, method=4)
    else: shutil.copy(f"{T}/site/l/{i}.webp", f"public/sorties/l/{i}.webp")  # deja au bon format ; le refaire prend 7 s
    k = l.width / l.height
    if not MOINS:
        # la meme taille que `.as-so-logo` (styles/sorties.css), en pourcentage de la largeur
        w = min(29, 21 * k, 18.5 * math.sqrt(k)) / 100 * 480
        p = b.resize((480, 145), Image.LANCZOS)
        g = l.resize((round(w), round(w / k)), Image.LANCZOS)
        p.paste(g, (round(480 * 0.18 - w / 2), round((145 - g.height) / 2)), g)
        p.save(f"public/sorties/m/{i}.webp", quality=74, method=6)
    d = m["startDate"]
    S.append(dict(id=i, title=m["title"], quoi=cle(r["q"]), an=d["year"], mois=d["month"], jour=d["day"], pop=m["popularity"], note=m["averageScore"] or avant(m), ratio=round(k, 3), fond=r["f"], couleur=r["c"], v=hashlib.md5(b"".join(open(f"public/sorties/{x}/{i}.webp", "rb").read() for x in "bl")).hexdigest()[:6]))  # v : une image refaite change d'adresse
S = [s for s in json.load(open(F)) if s["id"] not in M] + S
open(F, "w").write("[\n" + ",\n".join(json.dumps(s, ensure_ascii=False) for s in S) + "\n]\n")
print(len(S), "titres ; sans note :", [s["title"]["romaji"][:30] for s in S if not s["note"]])
print({d: sum(os.path.getsize(f"public/sorties/{d}/{f}") for f in os.listdir(f"public/sorties/{d}")) // 1024 for d in "blm"}, "Ko")
