# Répertoire des composants

Le mot que Luc emploie → le fichier → ses règles. **À lire avant de créer ou de modifier un de ces
éléments.** Un élément absent d'ici et utilisé à deux endroits : l'ajouter. Une règle change : la
changer ici et dans le fichier, le même jour.

Règle commune : **un élément = un fichier.** On le réutilise, on ne le redessine pas. S'il manque une
variante, on l'ajoute au composant.

| Le mot | Le fichier | Contrôle automatique |
| --- | --- | --- |
| Barre de défilement (scrollbar) | [styles/scrollbar.css](../styles/scrollbar.css), [PageScrollbar](../components/shared/PageScrollbar.tsx), [ScrollGrip](../components/shared/ScrollGrip.tsx) | `check-composants` |
| Curseur (slider) | [Curseur](../components/shared/Curseur.tsx) ; note sur 10 au doigt : [StarSlider](../components/mobile/StarSlider.tsx) | |
| Interrupteur (toggle) | `Toggle` dans [Reglages](../components/settings/Reglages.tsx) | |
| Croix (fermer) | [closeButton](../components/fiche/closeButton.tsx) | |
| Fenêtre (modale, pop-up) | [AdaptiveDialog](../components/mobile/AdaptiveDialog.tsx) | `check-mobile` |
| Panneau du bas (mobile) | [Sheet](../components/mobile/Sheet.tsx), guide : [KIT.md](mobile/KIT.md) | `check-mobile` |
| Panneau de droite (PC) | [PanneauPC](../components/notifications/PanneauPC.tsx) et [panneau.ts](../lib/notifications/panneau.ts) | |
| Notice (petit message) | [noticeStore](../lib/notifications/noticeStore.ts), dessinée par [NoticeStack](../components/shared/NoticeStack.tsx) | |
| Animation d'arrivée (badge, notification) | [arrivee.tsx](../components/shared/arrivee.tsx) | |

## Barre de défilement

- **Un seul style, celui du profil** : blanc discret, plus clair au survol, encore plus quand on la
  tient. **Jamais rose.** Couleurs : `--as-barre`, `--as-barre-survol`, `--as-barre-tenue`.
- **Épaisse** (6 px, 8 au survol) pour une page entière : `<PageScrollbar />`.
- **Fine** (4 px, 6 au survol) pour un menu, un panneau, une liste : **rien à écrire**, elle est d'office.
  12 px se laissent attraper, même si 4 seulement sont dessinés.
- `.as-scroller` : la montrer aussi à l'horizontale, et au doigt.
- Au doigt, une longue liste reçoit `ScrollGrip`, à poser juste après la liste (`as-grip-host`).
- Rien d'autre n'habille une barre. Ailleurs, seul le **cacher** est permis (`scrollbar-width: none`).
- Piège : dans Chrome, `scrollbar-width: thin` éteint tout le reste. Ne jamais l'écrire.

## Curseur

- `Curseur` : rail fin, remplissage d'accent, une poignée, tout le rail cliquable. La valeur va dans une
  case à taper à droite du titre, pas sur la poignée.
- Au doigt, un curseur dans un `Sheet` porte `data-no-sheet-drag`.

## Interrupteur

- `role="switch"` et `aria-checked` ; toute la ligne porte le titre et une phrase d'explication.
- Il agit tout de suite : pas de bouton « Enregistrer ».
- Pour s'en servir hors des réglages : sortir `Toggle` dans `components/shared/`, ne pas le recopier.

## Croix

- `CLOSE_BTN` et `X_ICON` : même taille, même survol partout. En haut à droite, sous l'encoche au doigt.
- Échap et le geste retour ferment aussi.

## Fenêtre

- Toujours `AdaptiveDialog` : centrée sur PC, elle monte du bas au doigt.
- Un clic à côté ferme, sauf si un choix est obligatoire (`dismissible={false}`).

## Panneau du bas

- `Sheet` : même coin arrondi, même poignée, même geste. Un seul geste ferme.
- Garder le composant monté et piloter `open`, sinon il ne joue pas sa sortie.

## Panneau de droite

- Un seul à la fois : `ouvrePanneau("notifs")` ou `ouvrePanneau("reglages")`. Ouvrir l'un remplace l'autre.
- La page se resserre à côté. Largeur réglable, retenue ; double-clic sur la poignée : 480 px.
- Curseur dedans : **la page ne défile jamais**, même si le contenu tient sans barre (`molette`, PanneauPC).
- Un nouveau contenu = une valeur de plus dans `Quoi` ([panneau.ts](../lib/notifications/panneau.ts)).
- Les réglages y sont **à l'essai** : retirer `onClick` dans
  [lienReglages.ts](../lib/notifications/lienReglages.ts) ramène la page `/settings`.

## Notice

- `notify(…)`, `notify.success`, `notify.error`. Un `id` quand le même message peut se répéter.
- Une phrase, une action au plus. Rien d'important ne vit seulement dans une notice : elle s'en va.

## Animation d'arrivée

- L'image surgit en haut au centre, puis la carte s'ouvre à côté, tient quelques secondes, se referme.
- Survolée, elle attend. En plein écran, elle attend la sortie. **Jamais deux à la fois** : badges et
  notifications partagent la scène (`poseScene`, [arrivees.ts](../lib/notifications/arrivees.ts)).
- Elle joue même quand l'appareil coupe les animations (choix de Luc).
- Durées et courbes : seulement dans `arrivee.tsx`.
