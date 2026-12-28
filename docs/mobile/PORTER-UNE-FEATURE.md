# Porter une fonction PC sur mobile

1. **Lire** le composant, ses usages (`git grep`) et l'entrée de devlog du domaine.
2. **Lister** ce qu'il sait faire : boutons, survols, raccourcis, cas vide,
   erreur, invité, connecté.
3. **Choisir l'équivalent tactile** de chaque ligne :

   | PC | Mobile |
   | --- | --- |
   | Fenêtre centrée, menu déroulant long | Panneau du bas |
   | Survol qui informe | Appui, ou texte visible en permanence |
   | Survol qui révèle des boutons | Boutons toujours visibles |
   | Clic droit | Appui long **et** bouton « … » |
   | Raccourci clavier | Bouton |
   | Glisser à la souris | Pointer events + `touch-action: none` |
   | Beaucoup de petites cibles (clavier, grille d'icônes) | Une liste, puis un second panneau pour choisir |
   | Colonnes côte à côte | Empilées, ou onglets |

4. **Garder un seul composant.** Mise en page : classes `max-md:` ou
   `styles/mobile.css`. Structure vraiment différente : une branche
   `useIsMobile()` qui appelle les mêmes sous-composants et la même logique.
5. **Vérifier** : `check-mobile.mjs`, un scénario de plus dans le banc du
   domaine (`tools/browser-check/mobile-*.mjs`), les six tailles, puis
   `pc-regression.mjs`.
6. **Regarder les captures**, en français aussi : les textes y sont plus longs.
7. **Mettre à jour** `PARITE.md` et le devlog.

## Exemple : `SubtitleSettings`

Le contenu est sorti dans une constante, le rendu PC ne change pas :

```tsx
const touch = useTouchUI();
if (!open && !touch) return null;        // au doigt, rester monté pour la sortie
const content = <div>…</div>;
if (touch) return <Sheet open={open} onClose={onClose} title="…">{content}</Sheet>;
return <div className="fixed inset-0 …">{content}</div>;
```

Exemple plus gros, où la mise en page change vraiment : `ShortcutEditor`. La
logique est dans `useBinds()`, le PC et le téléphone ont chacun leur rendu.
