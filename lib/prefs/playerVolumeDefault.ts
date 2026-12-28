/**
 * Volume de depart des lecteurs qu'on lance soi-meme (episodes, bande-annonce
 * de la fiche), tant que le visiteur n'en a pas choisi un (`aniscroll:volume`).
 *
 * 0,5 et non 1 (17/12/2026, Luc : « 100 % par defaut ? »). Les grands sites
 * partent a 100 %, mais YouTube normalise le volume de ses videos ; nos flux
 * d'episodes ne le sont pas, et un premier lancement au casque a 100 % est le
 * cas a eviter. C'est aussi la regle deja posee sur le site pour un son qu'on a
 * demande : le profil part a 0,5 (ProfileHero). Les apercus au survol, eux,
 * restent a 0,15 (previewVolume.ts).
 */
export const PLAYER_DEFAULT_VOLUME = 0.5;

/**
 * AU DOIGT, LE TELEPHONE REGLE LE SON (24/12/2026, Luc) : ses boutons decident du niveau,
 * le lecteur est toujours a fond et n'a qu'un bouton, coupe ou non. Un niveau choisi
 * ailleurs y est ignore, et rien n'y est enregistre.
 */
export const volumeDuTelephone = () =>
  typeof window !== "undefined" && window.matchMedia("(hover: none) and (pointer: coarse)").matches;
