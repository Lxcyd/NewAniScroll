# Le kit

## Choisir

| Besoin | Composant |
| --- | --- |
| Fenêtre au même contenu sur PC et mobile | `AdaptiveDialog` |
| Fenêtre au rendu PC particulier (animation, plein écran) | `useTouchUI()` + `Sheet`, rendu PC gardé tel quel |
| Fenêtre que son parent démonte | `Sheet` + `useSheetExit` |
| Note sur 10 | `StarSlider` |
| Bouton « mou » | rien à faire ; `as-press` sur un lien |

## `AdaptiveDialog`

```tsx
<AdaptiveDialog open={open} onClose={close} label="Noter" sheetTitle="Noter">
  …
</AdaptiveDialog>
```

`panelClassName` n'habille que le PC. `dismissible={false}` : ni voile ni
glissement ne ferment ; le geste retour appelle quand même `onClose`.

## `Sheet`

```tsx
<Sheet open={open} onClose={close} title="Filtres" footer={<Appliquer />}>…</Sheet>
```

| Propriété | Effet |
| --- | --- |
| `title`, `footer` | Fixes ; seul le corps défile |
| `fill` | Hauteur constante, pour une liste qui change (recherche) |
| `bareHeader` | Le contenu dessine son en-tête, la poignée se pose dessus |
| `underKeyboard` | Le panneau passe sous le clavier ; la liste se garde `--as-kb` de vide en bas (recherche) |
| `grip` | Poignée de défilement à tirer quand le contenu dépasse (`ScrollGrip`) |
| `onExited` | Appelé après la sortie |
| `contentClassName="as-sheet-column"` | Filtres fixes, seule `.as-scroller` défile |

Dans le contenu : `data-sheet-grip` (toujours tirable), `data-no-sheet-drag`
(jamais : curseurs, cartes à glisser).

Garder le composant **monté** et piloter `open`. Démonté d'un coup, il ne joue
pas sa sortie. Si le parent démonte :

```tsx
const exit = useSheetExit(onClose);
<Sheet {...exit}>…</Sheet>   // les boutons appellent exit.onClose
```

`handle={false}` quand le panneau commence par une image : pas de petit trait dessus,
il se tire quand même.

Un panneau qui en ouvre un autre : mettre le second `Sheet` **dans** le contenu
du premier. Seul celui du dessus reçoit Échap.

Une fenêtre PC à garder telle quelle (`as-sfp`, `as-lm`, `as-rr`) : la poser dans
le `Sheet` avec la classe `as-in-sheet`, qui retire cadre, fond et animation.
Une liste de choix : `contentClassName="as-touch-list px-3 pb-4"` et des lignes
`as-list-opt`. Des filtres : `as-chips` / `as-chip` (exemple :
`components/search/TouchFilters.tsx`).

Les menus `Dropdown` et `MultiDropdown` (`WidgetSettings.tsx`) passent seuls en
panneau au doigt ; `title` donne le titre de ce panneau.

`.as-sheet-root` est à z-index 10005 : au-dessus du studio (10003-10004), sous sa
visite guidée (10009).

**Piège :** le contenu est monté un rendu *après* `open`. Un effet sur `[open]`
qui lit `ref.current` y trouve `null`. Utiliser un état :
`const [el, setEl] = useState(null)` puis `ref={setEl}`.

## `PreviewSheet`

L'appui long sur un animé (`HoverPreviewProvider` choisit : carte au survol sur PC,
panneau au doigt). Les deux dessinent `PreviewBody` : y ajouter un bouton le met aux
deux endroits. Dans tout `Sheet`, ouvrir une fiche avec `router.push`, pas un lien :
le panneau arrête le clic avant qu'il n'ouvre la pop-up.

## `ImageViewer`

Images en plein écran au doigt : glisser, pincer, double appui, tirer pour fermer.
Montée ouverte par son parent, démontée dans `onClose`. Exemple : `Artworks.tsx`
(le PC garde sa propre fenêtre).

## Ressort (`lib/mobile/spring.ts`)

`springTo(el, cible, { velocity, preset })` : `sheet`, `snappy` (petite pièce) ou
`exit` (sans rebond). N'anime que `transform`.

## Liste longue

`useFenetres` (`components/profile/listeFenetre.ts`) ne monte que les lignes proches
de l'écran et remplace les autres par une cale de même hauteur. À reprendre dès qu'une
liste peut dépasser une centaine de lignes.

## Liste qui défile dans sa boîte

`<ScrollGrip target={ref} />` juste après la liste, et `as-grip-host` sur la liste :
place réservée à droite et poignée à tirer. Au doigt seulement ; à la souris, la
barre commune de `globals.css`. Ne pas poser `scrollbar-width` : Chrome éteint
alors l'habillage commun.
