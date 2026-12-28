import { useSyncExternalStore, useState } from "react";
import { signIn } from "next-auth/react";
import { useTranslation } from "react-i18next";
import AdaptiveDialog from "@/components/mobile/AdaptiveDialog";
import { currentSession } from "@/lib/auth/clientSession";
import { leaveIfExpired } from "@/lib/auth/sessionExpired";
import { notify } from "@/lib/notifications/noticeStore";
import { useUneSeule } from "@/lib/ui/uneSeule";
import PasswordField from "./PasswordField";

/**
 * LE MOT DE PASSE AVANT UNE ACTION SENSIBLE (25/12/2026, Luc), puis une heure de tranquillite sur
 * cet appareil. Le serveur tient l'heure (sessions.confirmed_at).
 *
 *   exige()            → vrai si on peut continuer. Pour ce qui se passe dans le navigateur :
 *                        importer, vider la liste. Sans compte, il n'y a rien a demander.
 *   appelConfirme(url) → un `fetch` : si le serveur repond « confirmationRequise », la fenetre
 *                        s'ouvre et l'appel repart.
 *
 * <FenetreConfirme/> est monte une fois, par la page des reglages.
 */
type Par = "password" | "anilist";
type Demande = { par: Par; repond: (ok: boolean) => void } | null;
let demande: Demande = null;
const ecoutent = new Set<() => void>();
const pose = (d: Demande) => {
  demande = d;
  ecoutent.forEach((f) => f());
};
const ouvre = (par: Par) =>
  new Promise<boolean>((ok) => {
    demande?.repond(false);
    pose({ par, repond: ok });
  });
const finit = (ok: boolean) => {
  const d = demande;
  pose(null);
  d?.repond(ok);
};

export async function exige(erreur: string): Promise<boolean> {
  if (!(await currentSession())?.user?.uid) return true;
  const r = await fetch("/api/v2/account/confirm").catch(() => null);
  const d = await r?.json().catch(() => null);
  if (!r?.ok || !d) {
    if (r) void leaveIfExpired(r);
    notify.error(erreur);
    return false;
  }
  return d.confirme || ouvre(d.par);
}

/** Rend null si la personne a renonce. */
export async function appelConfirme(url: string, init?: RequestInit): Promise<Response | null> {
  const r = await fetch(url, init);
  if (r.status !== 403) return r;
  const d = await r.clone().json().catch(() => null);
  if (d?.error !== "confirmationRequise") return r;
  return (await ouvre(d.par)) ? fetch(url, init) : null;
}

export default function FenetreConfirme() {
  const { t } = useTranslation();
  const d = useSyncExternalStore((f) => (ecoutent.add(f), () => void ecoutent.delete(f)), () => demande, () => null);
  const [mot, setMot] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [vu, setVu] = useState<Par>("password"); // garde le texte pendant la fermeture
  if (d && d.par !== vu) setVu(d.par);
  const ferme = (ok: boolean) => {
    setMot("");
    setErreur(null);
    finit(ok);
  };
  useUneSeule(!!d, () => ferme(false));
  const valide = async () => {
    if (vu === "anilist") {
      setOccupe(true);
      return void signIn("AniListProvider", { callbackUrl: `${window.location.pathname}#account` });
    }
    setOccupe(true);
    try {
      const r = await fetch("/api/v2/account/confirm", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: mot }) });
      if (r.ok) return ferme(true);
      void leaveIfExpired(r);
      const e = (await r.json().catch(() => null))?.error;
      setMot(""); // un mot de passe faux ne reste pas a effacer
      setErreur(String(t(`auth.errors.${e}`, t("auth.errors.generic") as string)));
    } catch {
      setErreur(String(t("auth.errors.generic")));
    } finally {
      setOccupe(false);
    }
  };
  const titre = String(t("auth.confirme.titre"));
  return (
    <AdaptiveDialog open={!!d} onClose={() => ferme(false)} label={titre} escape>
      <form
        data-confirme={vu}
        onSubmit={(e) => {
          e.preventDefault();
          if (!occupe && (vu === "anilist" || mot)) void valide();
        }}
      >
        <h3 className="text-lg font-semibold">{titre}</h3>
        <p className="mb-4 mt-1 text-sm leading-snug text-white/60">{t(vu === "anilist" ? "auth.confirme.anilist" : "auth.confirme.texte")}</p>
        {vu === "password" && <PasswordField value={mot} onChange={setMot} placeholder={String(t("auth.passwordLabel"))} autoFocus />}
        {erreur && <p role="alert" className="mt-2 text-sm text-red-300">{erreur}</p>}
        <div className="mt-5 flex gap-2">
          <button type="button" onClick={() => ferme(false)} className="min-h-[44px] flex-1 rounded-lg bg-white/10 text-sm font-medium transition hover:bg-white/15">
            {t("settings.list.clearCancel")}
          </button>
          <button type="submit" disabled={occupe || (vu === "password" && !mot)} className="min-h-[44px] flex-1 rounded-lg bg-action text-sm font-medium text-white transition hover:brightness-110 disabled:opacity-50">
            {t(occupe ? "auth.working" : vu === "anilist" ? "auth.continueWithAniList" : "auth.confirme.valider")}
          </button>
        </div>
      </form>
    </AdaptiveDialog>
  );
}
