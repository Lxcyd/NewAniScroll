# AniScroll — Design Specification

> Niveau d'interaction cible : **L2+** (scroll reveal, parallax, scenes) sur Home et Info page ; **L2** sur Discover ; **L1** poli partout ailleurs.
> Source de vérité des couleurs : `lib/theme.ts`. Cette spec ne duplique pas les valeurs hex — elle les référence.

---

## 1. Visual Theme & Atmosphere

**Philosophie :** "Cinematic dark streaming" — theatrical darkness avec un seul point de lumière rose. L'interface s'efface pour que l'œuvre soit au premier plan.

**Mots-clés :** Immersif · Cinématique · Sobre · Premium · Communautaire

**Ton :** Sérieux mais chaleureux. Jamais froid ou corporate. La rose accent est un spot de scène, pas un logo SaaS.

**Références visuelles :**
- Home : doubao.com/about (scroll-driven narrative, epicenters espacés)
- Info page : Letterboxd (artwork dominant, typographie dense mais aérée)
- Motion : Apple Vision Pro (entrées lentes et délibérées, jamais pressées)

**Dark mode :** Permanent. Pas de toggle. Le fond `#0e0e16` est un bleu-noir profond, pas un gris neutre.

**Interaction tier :**
- Home → L2+ (3 WOW epicenters + easter egg)
- Info page → L2 (parallax hero déjà en place via CSS scroll-driven, blur-reveal headings, stagger characters)
- Discover → L2 (GlareHover 3D tilt, noise overlay)
- Toutes les autres pages → L1 (hover, press, mount fade, stagger — ce qui existe déjà)

---

## 2. Color Palette & Roles

Toutes les couleurs sont des CSS custom properties injectées par `lib/theme.ts` via `asCssVars()`. **Zéro hex hardcodé dans le nouveau code.**

```css
/* Brand */
--brand-primary:        #E94560   /* accent principal — CTA, focus, actif, glow */
--brand-secondary:      #FF7F57   /* gradient chaud — logo, dégradés décoratifs */
--brand-primary-hover:  #D83A55   /* hover sur action */
--brand-primary-active: #C12F4A   /* pressed/active */
--brand-glow:           rgba(233, 69, 96, 0.35)  /* ambient glow fort */

/* Surfaces (cool blue-black) */
--surface-bg:           #0e0e16   /* fond page */
--surface-card:         #1a1a24   /* carte / panneau */
--surface-surface:      #22222e   /* surface élevée (inputs, secondary buttons) */
--surface-tertiary:     #0c0d10   /* plus sombre (footer, nav scrim) */

/* Text */
--text-body:            #dbdcdd   /* corps */
--text-muted:           rgba(255, 255, 255, 0.6)   /* secondaire */
--text-faint:           rgba(255, 255, 255, 0.4)   /* légendes, captions */
```

**Rôles des nouvelles valeurs L2 (RGB auxiliaires pour rgba()) :**

```css
/* SpotlightCard glow — radial 400px, opacity suit le hover */
--spotlight-glow:   rgba(233, 69, 96, 0.15)

/* Hero cursor spotlight — radial 600px, permanent mais très doux */
--cursor-glow:      rgba(233, 69, 96, 0.08)

/* NavBar glass state */
--nav-glass-bg:     rgba(6, 6, 9, 0.6)
--nav-glass-border: rgba(255, 255, 255, 0.06)
```

---

## 3. Typography Rules

**Stack (self-hosted via Fontsource, Latin subset only) :**

| Rôle | Famille | Poids utilisés |
|---|---|---|
| Display / UI / titres | Outfit | 400 500 600 700 |
| Corps / descriptions | Karla | 400 500 700 |
| Info page (titre anime) | Space Grotesk | 500 700 |
| Info page (corps + meta) | Inter | 400 500 |

**Échelle de taille :**

| Token | Taille | Usage |
|---|---|---|
| Hero H1 | clamp(2rem, 5vw, 3.5rem) | Titre anime dans le hero home |
| Section H2 | 20px / font-bold / Karla | Titres de section (`Tendances`, `Planning`, etc.) |
| Card title | 14–15px / font-medium | Titre sur une carte |
| Body | 15px | Description courante |
| Caption | 13px | Métadonnées, labels |

**Règle dégradé sur les headings (text-decoration-rules) :**
- Gradient autorisé **uniquement** sur H1 hero et H2 de section au moment du reveal blur-sweep
- **Jamais** sur du texte inline, des boutons, ou des éléments de liste
- Dégradé recommandé quand le fond est sombre ET que le heading ouvre une section majeure
- Forme : `linear-gradient(135deg, var(--text-body) 0%, var(--brand-primary) 100%)` — discret, jamais saturé

**Police de secours CJK (si contenu japonais) :** Noto Sans SC en tête, sinon Outfit en fallback — ne pas laisser le fallback système.

---

## 4. Component Stylings

### NavBar

| État | Style |
|---|---|
| default (haut de page) | transparent, texte `--text-body` |
| scrolled ≥20px | `bg-tersier` (#0c0d10) |
| **glass ≥60px** (nouveau) | `rgba(6,6,9,0.6)` + `backdrop-filter: blur(12px)` + `border-bottom: 1px solid rgba(255,255,255,0.06)` |
| fondu info page | CalqueBarre gère (glass désactivé quand `html.as-nav-fondu`) |
| focus ring | `outline: 2px solid var(--brand-primary)` |

### PosterCard (carousel)

| État | Style |
|---|---|
| default | `rounded-md`, `shadow-poster`, `overflow-hidden` |
| hover | `scale(1.05)` + `shadow-lg` (120ms `--as-ease-out`) |
| active / press | `scale(0.97)` (class `as-press`) |
| **spotlight** (nouveau) | `::before` radial-gradient 400px, `opacity: 0 → 1` via CSS hover, `--mx`/`--my` via JS |
| focus | outline brand-primary |

### DiscoverCard

| État | Style |
|---|---|
| default | Full-bleed, background blurred 6px, gradient overlay |
| **tilt hover** (nouveau) | `perspective(1000px) rotateX(var(--ty)) rotateY(var(--tx))`, ±8deg max |
| drag | transform inline, transition none |
| **noise** (nouveau) | SVG feTurbulence inline, opacity 0.03, mix-blend-mode overlay |

### Section Heading (H2)

| État | Style |
|---|---|
| default | `font-karla text-[20px] font-bold text-txt` |
| **reveal** (nouveau) | `as-blur-h2` — clip-path sweep + filter blur(8px→0), 480ms |
| revealed | stable, pas d'animation résiduelle |

---

## 5. Layout Principles

**Pas de changement structurel.** Les effets L2 sont des couches décoratives.

- Container max-width : non contraint (pleine largeur avec padding horizontal)
- Carousels : `overflow-x-auto`, `flex`, `gap-3`
- Grid responsive : Tailwind `grid-cols-*` selon les breakpoints existants
- Le marquee strip (nouveau) : `h-10`, `overflow-hidden`, entre hero et carousels — aucun impact sur le flow

---

## 6. Depth & Elevation

| Niveau | Élément | Technique |
|---|---|---|
| 0 — Page | Fond | `--surface-bg` |
| 1 — Card | Cartes, panneaux | `--surface-card`, `shadow-poster` |
| 2 — Elevated | Menus, modales | `--surface-surface`, `shadow-menu` |
| **3 — Spotlight** (nouveau) | SpotlightCard `::before` | z-index 1 dans la carte, pointer-events none, radial-gradient |
| **4 — Noise** (nouveau) | Discover background | z-index 1, opacity 0.03, mix-blend-mode overlay, statique |

---

## 7. Animation & Interaction

### Vocabulaire de base (inchangé — c'est la loi)

```css
--as-dur-1: 120ms   /* hover, press, couleur */
--as-dur-2: 200ms   /* fade, menu, tab */
--as-dur-3: 320ms   /* page enter, dialogue */
--as-ease-out: cubic-bezier(0.2, 0.7, 0.2, 1)   /* entrée */
--as-ease-in:  cubic-bezier(0.4, 0, 1, 1)         /* sortie */
```

### Nouveaux tokens L2

```css
--as-marquee-speed: 40s     /* vitesse défilement manifesto */
--as-blur-h2-dur:   480ms   /* sweep heading */
--as-tilt-max:      8deg    /* amplitude GlareHover */
```

### Animations ajoutées

**`.as-spotlight`** — SpotlightCard glow
- `::before` radial-gradient 400px à `--mx`/`--my`
- JS : `pointermove` → `getBoundingClientRect()` → update CSS vars, rAF-throttled
- Guard : `pointerType !== 'mouse'`
- Uniquement sous `@media (hover: hover) and (pointer: fine)`

**`.as-scroll-reveal`** — Scroll reveal générique
- Base : `opacity: 0` + `translateY(calc(var(--as-rise) * 2))`
- Reveal : `[data-revealed]` → `opacity: 1` + `translateY(0)`, 320ms `--as-ease-out`
- Stagger : `[data-i]` → `transition-delay: min(--i, 6) * 50ms`
- Trigger : `IntersectionObserver`, threshold 0.1, rootMargin `-60px` bottom

**`.as-blur-h2`** — Section heading reveal
- `@keyframes` : `clip-path: inset(0 100% 0 0) → inset(0 0% 0 0)` + `filter: blur(8px) → blur(0)`
- Durée : 480ms, `cubic-bezier(0.16, 1, 0.3, 1)` (spring doux)
- `animation-play-state: paused → running` via `[data-revealed]`

**`.as-marquee-track`** — Manifesto strip
- `@keyframes as-marquee` : `translateX(0) → translateX(-50%)`, durée `var(--as-marquee-speed, 40s)`, linear infinite
- Contenu doublé pour seamless loop
- `will-change: transform` (layer GPU propre)

**`.as-hero-cursor-spotlight`** — Cursor spotlight hero
- `::after` radial-gradient 600px à `--cursor-x`/`--cursor-y` (défaut: 50%)
- JS : `pointermove` → update `--cursor-x`/`--cursor-y` en %, rAF-throttled
- Guard : `pointerType !== 'mouse'`
- Uniquement sous `@media (hover: hover) and (pointer: fine)`

**`.as-hero-title-sweep`** — Title reveal on mount
- `@keyframes` : `clip-path: inset(0 100% 0 0) → inset(0 0% 0 0)`, `opacity: 0 → 1`
- Durée : 640ms, `cubic-bezier(0.16, 1, 0.3, 1)`, delay 300ms, `animation-fill-mode: both`
- Joue une seule fois au mount (pas d'IntersectionObserver — le hero est toujours above fold)

**GlareHover Discover** — 3D tilt
- `transform: perspective(1000px) rotateX(var(--ty, 0deg)) rotateY(var(--tx, 0deg))`
- JS : `pointermove` → compute angle depuis center, write `--tx`/`--ty`, rAF-throttled
- Transition CSS : 300ms `--as-ease-out` au repos, `none` pendant drag
- Amplitude max : ±8deg

**NavBar glass** — backdrop-blur on scroll
- Trigger : scroll ≥60px AND NOT `html.as-nav-fondu`
- `background: rgba(6,6,9,0.6)`, `backdrop-filter: blur(12px)`, `border-bottom: 1px solid rgba(255,255,255,0.06)`
- Transition : `background-color`, `backdrop-filter`, `border-color` sur `--as-dur-2`

### prefers-reduced-motion

```css
@media (prefers-reduced-motion: reduce) {
  /* --as-rise est déjà 0px sous reduce → scroll-reveal = opacity-only */
  .as-blur-h2 { animation: none; opacity: 0; }
  .as-blur-h2[data-revealed] { opacity: 1; transition: opacity var(--as-dur-2) var(--as-ease-out); }
  .as-marquee-track { animation: none; }
  .as-hero-title-sweep { animation: as-fade-in var(--as-dur-3) var(--as-ease-out) 200ms both; }
  /* GlareHover : désactivé via le guard JS pointerType avant tout rAF */
}
```

---

## 8. Do's and Don'ts

### Do's

1. Guard `if (e.pointerType !== 'mouse') return` **avant** tout rAF sur les effets pointermove (SpotlightCard, cursor spotlight, GlareHover).
2. Utiliser `var(--as-rise)` pour l'amplitude Y des scroll-reveal — c'est automatiquement 0px sous `prefers-reduced-motion`.
3. `IntersectionObserver` avec `{ threshold: 0.1, rootMargin: '0px 0px -60px 0px' }` pour les reveals — légèrement anticipé sur le viewport.
4. `will-change: transform` uniquement sur les éléments qui **vont** animer transform, retiré après via `transitionend` si l'animation est one-shot.
5. Tester chaque effet sous `prefers-reduced-motion: reduce` dans les DevTools avant de considérer la tâche terminée.
6. `backdrop-filter: blur()` ≤14px partout. NavBar : 12px. Boutons hero existants : 13px. C'est le plafond.
7. Pour les grids d'objets (cartes anime, personnages) : utiliser l'index du `.map()` comme `--i` pour `as-stagger`, capé à 8.
8. Poser `aria-hidden="true"` sur tout élément purement décoratif (marquee, noise overlay, spotlight `::before`).

### Don'ts

1. **Jamais** `filter: blur()` sur un élément en mouvement (drag, parallax, scroll). Le blur est réservé aux éléments qui deviennent nets (reveal), ou aux fonds statiques (Discover background).
2. **Jamais** `backdrop-filter: blur()` supérieur à 14px.
3. **Pas** de GSAP, Lenis, ou ScrollTrigger sur cette passe. L2 est atteignable avec CSS + IntersectionObserver + rAF.
4. **Pas** de WebGL sur cette passe.
5. **Pas** de `transition-all` — uniquement les propriétés explicites.
6. **Pas** de `filter: blur()` sur la carte Discover pendant le drag (le fond flou est un `background` statique via CSS, pas un blur dynamique).
7. **Pas** de scroll-jacking (Lenis, overscroll manipulation) sauf si un pin-scrub le requiert vraiment.
8. **Pas** de hard-coded hex dans le nouveau code — toujours `var(--brand-*)` ou `var(--surface-*)`.
9. **Pas** de nouvelle dépendance npm pour les effets visuels de cette passe.
10. **Pas** de modification des layouts existants — les effets sont des layers, pas des restructurations.

---

## 9. Responsive Behavior

| Breakpoint | Adapation |
|---|---|
| mobile (≤640px) | SpotlightCard désactivé (`@media (hover:hover) and (pointer:fine)` — guard CSS) |
| mobile | GlareHover désactivé (guard JS `pointerType !== 'mouse'`) |
| mobile | Marquee strip visible (h-10, text-xs) |
| mobile | Scroll-reveal actif partout |
| mobile | Hero cursor spotlight désactivé (guard `matchMedia('(hover:hover)')`) |
| mobile | NavBar glass actif (scroll ≥60px) |
| desktop | Tous les effets actifs |
| touch (hover:none) | Aucun effet pointer — l'interface reste fonctionnelle et propre |

**Touch targets :** ≥44×44px sur tous les éléments interactifs (déjà en place via pseudo-elements dans `styles/mobile.css`).

**Horizontal overflow :** Zéro sur ≤600px. Les effets décoratifs utilisent `position: absolute` + `overflow: hidden` sur leur container.
