/**
 * Les fonctions d'animation de framer-motion (domAnimation, ~165 Ko bruts), dans
 * leur propre chunk (07/12/2026, passe vitesse) : `<LazyMotion features={() =>
 * import("@/lib/ui/framerFeatures").then((r) => r.default)}>` les charge après
 * coup. Un `m.*` rend ses styles `initial` (ou `animate` sous
 * `initial={false}`) sans elles ; seules les transitions les attendent.
 */
import { domAnimation } from "framer-motion";

export default domAnimation;
