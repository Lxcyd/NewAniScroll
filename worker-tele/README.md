# tv.aniscroll.com

La page qu'une télé affiche. Elle sert à trois choses :

- **n'importe quelle télé** : on l'ouvre dans le navigateur, elle montre un code de six lettres ; on l'entre sur
  aniscroll.com après « Diffuser » ;
- **Chromecast** : c'est notre lecteur, déclaré chez Google. Son numéro va dans `NEXT_PUBLIC_CAST_APP_ID` (Vercel).
  Vide, le site utilise le lecteur standard de Google, sans Frembed, ni position ni décalage des sous-titres. Tant qu'il
  n'est pas publié chez Google, seuls les appareils de test déclarés le voient : numéro sur dev seulement ;
- **AirPlay** : `/airplay.m3u8` ajoute nos sous-titres à la playlist de l'épisode, l'Apple TV les affiche elle-même.

**Télécommande du compte** (Chromecast et télé à code) : le site donne à la télé un jeton signé (24 h) ; elle entre dans la pièce de ce compte (`/compte`,
classe `Compte`), où tous les appareils connectés au même compte la commandent. Chaque page
ouverte y garde une ligne endormie, prévenue quand la télé arrive (40 au plus). Le jeton ne dit rien du compte. La clé
`TELE_SECRET` est la même ici (`npx wrangler secret put TELE_SECRET`) et sur Vercel ; sans elle, personne n'entre.

Elle sert aussi au mode « par cet ordinateur » (`?presente=1`) : Chrome l'ouvre hors écran, elle rend son code au site.

`/st.vtt` nettoie les sous-titres et convertit les `.ass` d'Anizone en texte (`src/ass.js`). Anizone demande un lecteur
HLS intégré à la télé, que la page annonce en se connectant.

`src/index.js` relaie les messages (un salon par code, 10 minutes, un seul téléphone). `public/` est la page, en ES5 :
Samsung 2018 = Chromium 56, LG 2018 = Chromium 53.

```sh
npx wrangler dev --port 8799            # local
node ../tools/tele/relais.mjs           # codes, clés, essais au hasard
POOL=1 node ../tools/tele/page.mjs      # lecture et sous-titres en 720p, 1080p, 4K
npx tsx ../tools/tele/compte.mjs        # jetons refusés, comptes séparés (wrangler dev --var TELE_SECRET:…)
RESEAU=1 node ../tools/tele/page.mjs    # + un vrai épisode d'Anizone (Chrome 142 ou plus, CHROME_PATH)
npx tsx ../tools/tele/chrono.mjs <ip>   # le vrai Chromecast : démarrage, changement de lecteur, saut
npx tsx ../tools/tele/airplay.mjs       # playlists d'AirPlay (contenu seulement)
npx wrangler deploy                     # tv.aniscroll.com (ne touche pas au proxy vidéo)
```

La télé reçoit l'adresse directe de la vidéo. Celles d'ansembed et de vidmoly sont liées à l'adresse internet qui les a
demandées : téléphone en 4G et télé en Wi-Fi peuvent donc échouer.
