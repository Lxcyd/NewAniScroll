/** L'image du haut de la fiche au doigt, et de son squelette. Elle commence sous l'heure et la
    batterie ; son reflet remplit la place au-dessus, sans couture (25/12/2026, Luc : « on perd le
    haut de la banniere »). Sans encoche, elle commence en haut et le reflet est hors du cadre. */
export default function BanniereImage({ src }: { src: string }) {
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" className="as-fiche-img as-fiche-reflet" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" className="as-fiche-img" />
    </>
  );
}
