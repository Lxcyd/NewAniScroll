import dynamic from "next/dynamic";
import { signIn, signOut, useSession } from "next-auth/react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { exige } from "@/components/auth/Confirme";
import AniListLogo from "@/components/media/aniList";
import type { SyncDirection } from "@/components/shared/SyncDirectionModal";
import { avatarFrom } from "@/lib/auth/avatar";
import { notify } from "@/lib/notifications/noticeStore";
import { setSyncPrefs, useSyncPrefs } from "@/lib/prefs/syncPrefs";
import { useUneSeule } from "@/lib/ui/uneSeule";
import Aide from "./Aide";
import { BTN, BTN_PLEIN, Carte, Fenetres, Groupe, Ligne, Section } from "./Lignes";

const SyncDirectionModal = dynamic(() => import("@/components/shared/SyncDirectionModal"), { ssr: false });
const moteur = () => import("@/lib/list/syncEngine");

export default function AniList() {
  const { t } = useTranslation();
  const { data: session }: any = useSession();
  const relie = !!session?.user?.token;
  const avatar = avatarFrom(session?.user?.anilistAvatar);
  const { enabled } = useSyncPrefs();
  const [demande, setDemande] = useState(false);
  const [occupe, setOccupe] = useState(false);
  useUneSeule(demande, () => !occupe && setDemande(false));
  /** Le mot de passe avant d'ecraser la liste, puis une heure tranquille. */
  const siConfirme = (f: () => void) => void exige(String(t("auth.errors.generic"))).then((ok) => ok && f());

  const lance = async (sens: "fromAniList" | "toAniList" | "relit") => {
    setOccupe(true);
    try {
      const { fullSyncFromAniList, fullSyncToAniList, runAutoPauseSweep } = await moteur();
      const r = sens === "toAniList" ? await fullSyncToAniList() : await fullSyncFromAniList({ replace: sens === "fromAniList" });
      if (!r.ok) return void notify.error(t("settings.sync.syncFailed"));
      notify.success(t(sens === "toAniList" ? "settings.sync.pushed" : "settings.sync.synced", { count: r.count }));
      await runAutoPauseSweep().catch(() => {});
    } finally {
      setOccupe(false);
      setDemande(false);
    }
  };
  /** Quelle liste l'emporte a la premiere synchro. */
  const choisit = (sens: SyncDirection) => {
    setSyncPrefs({ enabled: sens !== "off", directionChosen: true });
    if (sens === "off") setDemande(false);
    else void lance(sens);
  };

  return (
    <Section id="sync" titre="AniList" desc={t("settings.sync.desc")}>
      <div className="flex items-center gap-4 rounded-xl bg-white/5 p-4 ring-1 ring-white/10 max-sm:flex-wrap max-sm:[&>button]:w-full">
        {relie ? (
          <>
            {/* L'avatar d'AniList, jamais celui choisi ici (25/12/2026, Luc). */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {avatar ? <img src={avatar} alt="" className="h-12 w-12 shrink-0 rounded-full object-cover ring-2 ring-white/10" /> : <div className="h-12 w-12 shrink-0 rounded-full bg-white/10" />}
            <div className="min-w-0 flex-1">
              <div className="truncate font-semibold">{session.user.anilistName || session.user.name}</div>
              <div className="text-xs text-white/50">{t("settings.sync.connected")}</div>
            </div>
            <button type="button" onClick={() => signOut({ redirect: false })} className={BTN}>{t("nav.signOut")}</button>
          </>
        ) : (
          <>
            <span className="shrink-0 origin-left scale-[70%]"><AniListLogo /></span>
            <div className="min-w-0 flex-1">
              <div className="font-semibold">{t("settings.sync.notConnected")}</div>
              <div className="text-xs text-white/50">{t("settings.sync.connectPrompt")}</div>
            </div>
            <button type="button" onClick={() => siConfirme(() => void signIn("AniListProvider"))} className={BTN_PLEIN}>{t("nav.signInWithAniList")}</button>
          </>
        )}
      </div>
      <Carte>
        <Groupe aide={<Aide id="sync" />} label={t("settings.sync.master")} desc={t(relie ? "settings.sync.masterDesc" : "settings.sync.masterDescGuest")} checked={enabled} disabled={!relie} onChange={(v) => (v ? siConfirme(() => setDemande(true)) : setSyncPrefs({ enabled: false }))}>
          <Ligne titre={t("settings.sync.resyncNow")} desc={t("settings.sync.resyncDesc")}>
            <button type="button" disabled={occupe || !enabled || !relie} onClick={() => void lance("relit")} className={BTN}>{t(occupe ? "settings.sync.syncing" : "settings.sync.resync")}</button>
          </Ligne>
        </Groupe>
      </Carte>
      <Fenetres>
        <SyncDirectionModal open={demande} onChoose={choisit} onCancel={() => setDemande(false)} busy={occupe} />
      </Fenetres>
    </Section>
  );
}
