import { useContext, useEffect, useLayoutEffect, useRef, type ComponentType, type ReactNode } from "react";
import type { NextRouter } from "next/router";
import { HeadManagerContext } from "next/dist/shared/lib/head-manager-context.shared-runtime";
import { RouterContext } from "next/dist/shared/lib/router-context.shared-runtime";
import { setUnderAsleep } from "@/lib/fiche/popupLinks";
import { GelContext } from "@/lib/mobile/gel";
import { baseGardee, LECTURE } from "@/lib/mobile/gardees";

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;
const TETE_MUETTE = { mountedInstances: new Set<ReactNode>(), updateHead: () => {} };

/** Endormi, le contenu garde l'adresse qu'il avait et ne touche plus au titre de
    l'onglet : sinon il se redessinerait pour la page qui le couvre. */
export function Gel({ actif, children }: { actif: boolean; children: ReactNode }) {
  const routeur = useContext(RouterContext);
  const tete = useContext(HeadManagerContext);
  const garde = useRef(routeur);
  if (!actif) garde.current = routeur;
  return (
    <RouterContext.Provider value={garde.current}>
      <HeadManagerContext.Provider value={actif ? (TETE_MUETTE as any) : tete}>
        <GelContext.Provider value={actif}>{children}</GelContext.Provider>
      </HeadManagerContext.Provider>
    </RouterContext.Provider>
  );
}

function Page({ nom, gele = false, y = 0, children }: { nom: "base" | "lecture"; gele?: boolean; y?: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useIsoLayoutEffect(() => {
    const el = ref.current;
    if (!gele || !el) return;
    // Sous une fiche, elle est deja figee a sa place (FicheSheet `freeze`).
    if (!el.hasAttribute("data-fige")) el.style.top = `${-y}px`;
    const arretees = [...el.querySelectorAll("video")].filter((v) => !v.paused);
    arretees.forEach((v) => v.pause());
    setUnderAsleep(true);
    return () => {
      if (el.hasAttribute("data-fige")) return;
      setUnderAsleep(false);
      arretees.forEach((v) => v.isConnected && v.muted && v.play().catch(() => {}));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `y` est lu a l'endormissement
  }, [gele]);
  return (
    <div ref={ref} className="as-page" data-page={nom} data-gardee={gele ? "" : undefined}>
      <Gel actif={gele}>{children}</Gel>
    </div>
  );
}

const pareils = (a: any, b: any) => {
  const cles = Object.keys(a);
  return cles.length === Object.keys(b).length && cles.every((k) => a[k] === b[k]);
};

/**
 * La page affichee et, au doigt pendant la lecture, la page principale endormie
 * dessous (lib/mobile/gardees). Sur PC il n'y a jamais que la premiere.
 */
export default function PagesGardees({ Component, pageProps, router }: { Component: ComponentType<any>; pageProps: any; router: NextRouter }) {
  const lit = LECTURE.test(router.pathname);
  const fond = useRef<{ el: JSX.Element; Component: ComponentType<any>; props: any } | null>(null);
  const reveil = useRef(false);
  const page = <Component {...pageProps} />;
  if (!lit) {
    const f = fond.current;
    // La page gardee revient : le meme element, donc React n'a rien a refaire.
    if (!(reveil.current && f && f.Component === Component && pareils(f.props, pageProps))) fond.current = { el: page, Component, props: pageProps };
  }
  const garde = lit ? baseGardee() : null;
  const montre = !lit || (garde && fond.current);
  useEffect(() => {
    reveil.current = lit;
    if (lit && !garde) fond.current = null;
  });
  return (
    <>
      {lit && (
        <Page key="lecture" nom="lecture">
          {page}
        </Page>
      )}
      {montre && (
        <Page key="base" nom="base" gele={lit} y={garde?.y}>
          {fond.current!.el}
        </Page>
      )}
    </>
  );
}
