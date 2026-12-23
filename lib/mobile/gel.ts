import { createContext, useContext } from "react";

/** Vrai dans une page ou une fiche gardee sous une autre (components/mobile/PagesGardees) :
    ce qui joue, compte ou ecoute doit s'arreter. */
export const GelContext = createContext(false);
export const useGel = () => useContext(GelContext);
