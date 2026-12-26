import Head from "next/head";
import { ReactNode, useEffect, useState } from "react";
import AdaptiveDialog from "@/components/mobile/AdaptiveDialog";
import Sheet from "@/components/mobile/Sheet";
import StarSlider from "@/components/mobile/StarSlider";
import MobileNav from "@/components/shared/MobileNav";
import { useTouchUI } from "@/lib/mobile/useTouchUI";
import { dateCopie } from "@/lib/profile/copieProfil";

/** Ce que ce telephone garde, et s'il promet de ne pas l'effacer (lib/mobile/stockage.ts). */
function Stockage() {
  const [texte, setTexte] = useState("Lecture…");
  useEffect(() => {
    const lit = async () => {
      const s = navigator.storage;
      const protege = await s?.persisted?.().catch(() => undefined);
      const place = (await s?.estimate?.().catch(() => undefined))?.usage;
      const copie = await dateCopie();
      setTexte([
        `Stockage protégé : ${protege === undefined ? "inconnu" : protege ? "oui" : "non"}`,
        `Place utilisée : ${place === undefined ? "inconnue" : `${Math.round(place / 1e6)} Mo`}`,
        `Copie du profil : ${copie ? new Date(copie).toLocaleString("fr-FR") : "aucune"}`,
      ].join("\n"));
    };
    void lit();
    // La demande part apres le chargement : on relit.
    const t = setTimeout(lit, 5000);
    return () => clearTimeout(t);
  }, []);
  return <p data-stockage className="whitespace-pre-line rounded-xl bg-white/[0.04] p-4 font-karla text-sm text-white/75 ring-1 ring-white/10">{texte}</p>;
}

/** Vitrine du kit mobile (docs/mobile/KIT.md). Non indexee, sans lien public. */
export default function LabMobile() {
  const touch = useTouchUI();
  const [open, setOpen] = useState<string | null>(null);
  const [note, setNote] = useState(7.5);
  const close = () => setOpen(null);
  const bouton = (id: string, texte: string) => (
    <button key={id} type="button" onClick={() => setOpen(id)} className="min-h-[48px] w-full rounded-xl bg-white/[0.07] px-4 text-left font-karla text-[15px] font-bold ring-1 ring-white/10">
      {texte}
    </button>
  );
  const long = Array.from({ length: 40 }, (_, i) => <p key={i} className="border-b border-white/[0.06] py-3 font-karla text-sm text-white/75">Ligne {i + 1}</p>);
  const action = (texte: string): ReactNode => (
    <button type="button" onClick={close} className="min-h-[48px] w-full rounded-xl bg-action font-karla text-[15px] font-bold text-white">{texte}</button>
  );
  return (
    <>
      <Head>
        <title>Kit mobile</title>
        <meta name="robots" content="noindex" />
      </Head>
      <main className="mx-auto flex min-h-screen max-w-[640px] flex-col gap-3 px-4 pb-10 pt-[max(24px,env(safe-area-inset-top))] text-white">
        <h1 className="font-outfit text-2xl font-bold">Kit mobile</h1>
        <p className="font-karla text-sm text-white/55">Interaction : {touch ? "tactile" : "souris"}</p>
        <Stockage />
        {bouton("court", "Panneau court")}
        {bouton("long", "Panneau long, avec pied")}
        {bouton("plein", "Panneau pleine hauteur")}
        {bouton("adaptatif", "Fenêtre adaptative (centrée sur PC)")}
        {bouton("saisie", "Panneau avec saisie (clavier)")}
        {bouton("ferme", "Panneau non refermable au doigt")}
        <section className="rounded-xl bg-white/[0.04] p-4 ring-1 ring-white/10">
          <h2 className="mb-3 font-karla text-sm font-bold text-white/70">Note : {note}</h2>
          <StarSlider value={note} onChange={setNote} label="Note" />
        </section>
      </main>
      <Sheet open={open === "court"} onClose={close} title="Panneau court"><p className="pb-4 font-karla text-sm text-white/75">Tire vers le bas, touche le voile ou fais retour.</p></Sheet>
      <Sheet open={open === "long"} onClose={close} title="Panneau long" footer={action("Compris")}>{long}</Sheet>
      <Sheet open={open === "plein"} onClose={close} title="Pleine hauteur" fill>{long}</Sheet>
      <AdaptiveDialog open={open === "adaptatif"} onClose={close} sheetTitle="Fenêtre adaptative" label="Fenêtre adaptative" escape>{action("Fermer")}</AdaptiveDialog>
      <Sheet open={open === "saisie"} onClose={close} title="Saisie"><textarea rows={4} placeholder="Écris ici" className="w-full rounded-xl bg-white/[0.06] p-3 outline-none ring-1 ring-white/10" /></Sheet>
      <Sheet open={open === "ferme"} onClose={close} title="Décision requise" dismissible={false}>{action("J'ai choisi")}</Sheet>
      <MobileNav />
    </>
  );
}
