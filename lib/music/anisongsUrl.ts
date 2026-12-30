/** L'adresse des autres musiques d'un anime. Une seule : deux `?v=` gardaient la meme reponse deux
 *  fois au bord. `v` : a monter avec la forme de la reponse (24 h de max-age au navigateur). */
export const anisongsUrl = (id: number | string) => `/api/v2/anisongs/${id}?v=7`;
