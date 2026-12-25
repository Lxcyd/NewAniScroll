import { useCallback, useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { useTranslation } from "react-i18next";
import { notify } from "@/lib/notifications/noticeStore";
import { installe, useInstallable } from "@/lib/notifications/installe";
import { effaceTests, essaieAlerte, useBoite } from "@/lib/notifications/boite";
import { useActivation } from "@/lib/notifications/useActivation";
import { appel, cetAppareil, etatPush, eteint, idIci, PUSH_EVENT, type AppareilVu, type EtatPush } from "@/lib/notifications/push";
import type { Langue } from "@/lib/notifications/types";
import { diagnostic } from "@/lib/notifications/diagnostic";
import { depuis } from "./CarteNotif";
import { OuAutoriser } from "./PropositionPush";
import GuideNotifs, { type Guide } from "./GuideNotifs";

/** Un nom qu'on touche pour le changer : trois « Linux, Chrome » se confondent. */
export function NomAppareil({ nom, ici, mots, onChange }: { nom: string; ici: string | null; mots: [string, string]; onChange: (nom: string) => void }) {
  const [ecrit, setEcrit] = useState<string | null>(null);
  const annule = useRef(false);
  if (ecrit === null)
    return (
      <button type="button" data-renomme="" title={mots[1]} aria-label={`${mots[1]} : ${nom}`} onClick={() => setEcrit(nom)} className="group/nom flex min-h-[28px] max-w-full items-center gap-1.5 text-left text-sm font-medium max-lg:min-h-[36px]">
        <span className="truncate">{nom}{ici && <span className="text-white/50"> ({ici})</span>}</span>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5 shrink-0 text-white/40 transition group-hover/nom:text-white" aria-hidden="true">
          <path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" />
        </svg>
      </button>
    );
  return (
    <input
      autoFocus
      value={ecrit}
      maxLength={40}
      aria-label={mots[0]}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setEcrit(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Escape") annule.current = true;
        if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
      }}
      onBlur={() => {
        if (!annule.current && ecrit.trim() !== nom) onChange(ecrit.trim());
        annule.current = false;
        setEcrit(null);
      }}
      className="h-9 w-full max-w-[260px] rounded-lg bg-white/10 px-2.5 text-sm font-medium outline-none ring-1 ring-white/20 focus:ring-white/50 max-lg:text-base"
    />
  );
}

/** « Sur cet appareil » et « Mes appareils », dans les reglages des notifications. */
const BOUTON = "min-h-[40px] rounded-lg px-3.5 text-sm font-semibold transition disabled:opacity-50 max-lg:min-h-[44px]";
const PLEIN = `${BOUTON} bg-action text-white hover:brightness-110`;
const DOUX = `${BOUTON} bg-white/10 text-white hover:bg-white/15`;
const CONNUES = ["refuse", "ignore", "plein", "indisponible"];

export default function PanneauPush() {
  const { t, i18n } = useTranslation();
  const langue: Langue = i18n.language?.startsWith("fr") ? "fr" : "en";
  const { data, status } = useSession();
  const uid: string | undefined = (data as any)?.user?.uid;
  const [etat, setEtat] = useState<EtatPush | null>(null);
  const [liste, setListe] = useState<AppareilVu[]>([]);
  const [ferme, setFerme] = useState(false);
  const [enCours, setOccupe] = useState(false);
  const aTests = useBoite().some((l) => l.n.test);
  const [guide, setGuide] = useState<Guide | null>(null);
  const installable = useInstallable();
  const tk = useCallback((k: string, o?: object) => String(t(`settings.notif.push.${k}`, o as any)), [t]);

  const { occupe: demande, cachee, setBloque, active: allume } = useActivation(uid, setListe);
  const occupe = enCours || demande;
  // Bloque : on guette, et tout s'allume des que c'est autorise.
  useEffect(() => setBloque(etat === "refuse"), [etat, setBloque]);

  useEffect(() => {
    const lis = () => setEtat(etatPush(uid));
    lis();
    // L'autorisation se change aussi hors du site : on relit au retour.
    window.addEventListener(PUSH_EVENT, lis);
    document.addEventListener("visibilitychange", lis);
    return () => {
      window.removeEventListener(PUSH_EVENT, lis);
      document.removeEventListener("visibilitychange", lis);
    };
  }, [uid]);

  useEffect(() => {
    if (!uid) return setListe([]);
    let la = true;
    appel()
      .then((r) => la && setListe(r.appareils))
      .catch((e) => la && setFerme(e.message === "indisponible"));
    return () => {
      la = false;
    };
  }, [uid]);

  const fais = async (f: () => Promise<void>) => {
    if (occupe) return;
    setOccupe(true);
    try {
      await f();
    } catch (e: any) {
      const m = e?.message;
      if (m === "refuse") return;
      notify.error(tk(m === "rate" ? "tropEssais" : CONNUES.includes(m) ? m : "erreur"));
    } finally {
      setOccupe(false);
    }
  };
  const active = () => void allume().then((m) => m && notify.error(tk(CONNUES.includes(m) ? m : "erreur")));
  const coupe = () =>
    fais(async () => {
      const id = idIci();
      await eteint();
      if (id) setListe((await appel({ action: "retire", id })).appareils);
    });
  const essai = () =>
    fais(async () => {
      const r = await essaieAlerte((sauf) => appel({ action: "essai", sauf }));
      if (r.envoyes) notify.success(tk("essaiParti", { count: r.envoyes }));
      else notify.error(tk("essaiRien"));
    });
  const change = (a: AppareilVu, action: string) =>
    a.id === idIci() && action === "retire" ? coupe() : fais(async () => setListe((await appel({ action, id: a.id })).appareils));

  /* iOS ne laisse copier que pendant l'appui : le texte est pret avant. */
  const [diag, setDiag] = useState("");
  useEffect(() => {
    if (cetAppareil().sorte !== "ios" || etat !== "allume") return;
    const lis = () => void diagnostic().then(setDiag);
    lis();
    const id = window.setInterval(lis, 3000);
    return () => window.clearInterval(id);
  }, [etat]);
  const copie = () => navigator.clipboard.writeText(diag).then(() => notify.success(tk("diagnosticCopie")), () => notify.error(tk("erreur")));

  if (!etat) return <div className="h-[104px]" />;
  const sorte = cetAppareil().sorte;
  const regles: Guide = sorte === "ios" ? "iosr" : sorte === "android" ? "andr" : "pcr";
  const cle = ferme && uid ? "indisponible" : etat === "a-installer" ? "iosInstalle" : etat;
  const allumable = etat === "eteint" || etat === "allume";

  return (
    <div className="mb-4 rounded-xl bg-white/5 p-4 ring-1 ring-white/10" data-push={cle}>
      <div className="flex items-start gap-3.5">
        <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ring-1 ring-white/10 ${etat === "allume" && uid ? "bg-action text-white" : "bg-white/[0.07] text-white/80"}`}>
          <svg viewBox="0 0 24 24" fill="currentColor" className="h-6 w-6" aria-hidden="true">
            <path d="M12 22c1.1 0 2-.9 2-2h-4c0 1.1.9 2 2 2zm6-6v-5c0-3.07-1.63-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.64 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z" />
          </svg>
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-semibold leading-snug">{cle === "indisponible" ? tk("indisponible") : tk(!uid && etat === "allume" ? "eteint" : cle)}</div>
          {cle !== "indisponible" && (
            <div className="mt-0.5 text-[13px] leading-snug text-white/60">
              {tk(allumable && !uid && status !== "loading" ? "connexion" : etat === "refuse" && sorte === "pc" ? "bloqueDesc" : `${!uid && etat === "allume" ? "eteint" : cle}Desc`)}
            </div>
          )}
        </div>
      </div>
      {uid && etat === "refuse" && sorte === "pc" && <OuAutoriser texte={tk("ouAutoriser")} />}
      {cachee && <OuAutoriser texte={tk("ouRepondre")} />}
      {cle !== "indisponible" && (
        <div className="mt-3.5 flex flex-wrap gap-2">
          {uid && etat === "eteint" && <button type="button" className={PLEIN} disabled={occupe} onClick={active}>{tk(occupe ? "activation" : "activer")}</button>}
          {uid && etat === "allume" && (
            <>
              <button type="button" className={PLEIN} disabled={occupe} onClick={essai}>{tk("essai")}</button>
              {aTests && <button type="button" data-tests="" className={DOUX} disabled={occupe} onClick={() => void fais(effaceTests)}>{t("notifications.effacerTests")}</button>}
              <button type="button" className={DOUX} disabled={occupe} onClick={coupe}>{tk("couper")}</button>
              <button type="button" className={DOUX} onClick={() => setGuide(regles)}>{tk("aide")}</button>
              {diag && <button type="button" data-diagnostic="" className={DOUX} onClick={() => void copie()}>{tk("diagnostic")}</button>}
            </>
          )}
          {etat === "a-installer" && <button type="button" className={PLEIN} onClick={() => setGuide("ios")}>{tk("guide")}</button>}
          {etat === "refuse" && sorte !== "pc" && <button type="button" className={PLEIN} onClick={() => setGuide(regles)}>{tk("guide")}</button>}
          {uid && etat === "refuse" && sorte === "pc" && <button type="button" className={PLEIN} disabled={occupe} onClick={active}>{tk(occupe ? "activation" : "reessayer")}</button>}
          {uid && aTests && etat !== "allume" && <button type="button" data-tests="" className={DOUX} disabled={occupe} onClick={() => void fais(effaceTests)}>{t("notifications.effacerTests")}</button>}
        </div>
      )}
      {installable && (
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2.5 border-t border-white/10 pt-3.5">
          <p className="min-w-[200px] flex-1 text-[13px] leading-snug text-white/60">{tk("installerDesc")}</p>
          <button type="button" className={DOUX} onClick={() => void installe()}>{tk("installer")}</button>
        </div>
      )}
      {liste.length > 0 && (
        <div className="mt-4 border-t border-white/10 pt-3">
          <div className="text-[13px] font-semibold text-white/60">{tk("appareils")}</div>
          <ul className="divide-y divide-white/5">
            {liste.map((a) => {
              const ici = a.id === idIci();
              return (
                <li key={a.id} className="flex items-center gap-3 py-2.5" data-appareil={ici ? "ici" : "autre"}>
                  <div className="min-w-0 flex-1">
                    <NomAppareil nom={a.nom} ici={ici ? tk("ici") : null} mots={[tk("nom"), tk("renommer")]} onChange={(nom) => void fais(async () => setListe((await appel({ action: "renomme", id: a.id, nom })).appareils))} />
                    <div className="text-xs text-white/50">{!a.actif ? tk("muet") : ici ? tk("vuIci") : tk("vu", { quand: depuis(a.vuLe, langue) })}</div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={a.actif}
                    aria-label={a.nom}
                    disabled={occupe}
                    onClick={() => change(a, a.actif ? "coupe" : "rallume")}
                    className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${a.actif ? "bg-action" : "bg-white/15"}`}
                  >
                    <span className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white transition-transform ${a.actif ? "translate-x-5" : ""}`} />
                  </button>
                  <button type="button" disabled={occupe} onClick={() => change(a, "retire")} className="min-h-[36px] rounded-lg px-2 text-[13px] text-white/60 transition hover:bg-white/10 hover:text-white max-lg:min-h-[44px]">
                    {tk("retirer")}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <GuideNotifs guide={guide} onClose={() => setGuide(null)} />
    </div>
  );
}
