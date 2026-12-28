import Link from "next/link";
import Router from "next/router";
import type { MouseEvent, ReactNode } from "react";

/**
 * UN LIEN POUR LES LONGUES LISTES, AU DOIGT (24/12/2026, Luc : la barre « completement
 * buggee »). `next/link` observe chaque ligne et prepare sa route des qu'elle passe a
 * l'ecran : tirer la barre en traverse des dizaines par image, et la page restait bloquee
 * ~80 ms a chaque fois. Ici un simple <a>, sans rien preparer. L'appui ouvre la fiche comme
 * partout (lib/fiche/popupLinks l'intercepte avant), sinon le routeur prend la suite.
 * A la souris (`touch` faux), c'est toujours `next/link`.
 */
export default function LienLeger({ touch, href, children, ...reste }: { touch: boolean; href: string; className?: string; children: ReactNode }) {
  if (!touch) return <Link href={href} {...reste}>{children}</Link>;
  return (
    <a
      href={href}
      {...reste}
      onClick={(e: MouseEvent) => {
        if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
        e.preventDefault();
        void Router.push(href);
      }}
    >
      {children}
    </a>
  );
}
