import type { SVGProps } from "react";

/** L'ICONE DE L'ACCUEIL (Luc, 01/01/2027) : un torii, au trait comme les autres onglets, plein quand on y est. */
export const Torii = (p: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" {...p}>
    <path d="M2 4.5q10 3 20 0M4 11h16M7.4 6 6 20.5M16.6 6 18 20.5M12 6v5" />
  </svg>
);
export const ToriiPlein = (p: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" fill="currentColor" {...p}>
    <path d="M1.5 3.5Q12 6.5 22.5 3.5L23 6.5Q12 9 1 6.5zM3.5 10h17v2.2h-17zM5.5 8h2.8L7.8 21.5H4.8zM15.7 8h2.8l.7 13.5h-3zM10.9 8h2.2v2.5h-2.2z" />
  </svg>
);
