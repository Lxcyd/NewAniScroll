import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ComputerDesktopIcon, DevicePhoneMobileIcon } from "@heroicons/react/24/outline";
import { depuis } from "@/components/notifications/CarteNotif";
import { notify } from "@/lib/notifications/noticeStore";
import type { SessionVue } from "@/lib/auth/sessions";
import { appelConfirme } from "./Confirme";

/** Ou le compte est ouvert, et de quoi le fermer a distance (lib/auth/sessions.ts). */
export default function AppareilsConnectes({ uid }: { uid: string }) {
  const { t, i18n } = useTranslation();
  const fr = !!i18n.language?.startsWith("fr");
  const [liste, setListe] = useState<SessionVue[] | null>(null);
  const [occupe, setOccupe] = useState<string | null>(null);
  const tk = useCallback((k: string, o?: object) => String(t(`auth.appareils.${k}`, o as any)), [t]);

  useEffect(() => {
    let la = true;
    fetch("/api/v2/account/sessions")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => la && d && setListe(d.sessions))
      .catch(() => {});
    return () => {
      la = false;
    };
  }, [uid]);

  const coupe = async (corps: { action: string; id?: string }) => {
    setOccupe(corps.id ?? "autres");
    try {
      const r = await appelConfirme("/api/v2/account/sessions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) });
      if (!r) return;
      if (!r.ok) throw new Error();
      setListe((await r.json()).sessions);
      notify.success(tk(corps.id ? "fait" : "faitTous"));
    } catch {
      notify.error(t("auth.errors.generic"));
    } finally {
      setOccupe(null);
    }
  };

  if (!liste?.length) return null;
  const autres = liste.filter((s) => !s.ici).length;
  const jour = (ms: number) => new Intl.DateTimeFormat(fr ? "fr-FR" : "en-GB", { day: "numeric", month: "long", year: "numeric" }).format(ms);
  return (
    <div className="mt-4 rounded-xl bg-white/5 px-4 ring-1 ring-white/10" data-sessions="">
      <div className="pt-4">
        <div className="text-sm font-medium">{tk("titre")}</div>
        <div className="mt-0.5 text-xs text-white/50">{tk("desc")}</div>
      </div>
      <ul className="divide-y divide-white/5">
        {liste.map((s) => {
          const Icone = s.sorte === "pc" ? ComputerDesktopIcon : DevicePhoneMobileIcon;
          return (
            <li key={s.id} data-session={s.ici ? "ici" : "autre"} className="flex items-center gap-3 py-3">
              <Icone className="h-6 w-6 shrink-0 text-white/60" aria-hidden />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{s.nom}</div>
                <div className="text-xs leading-snug text-white/50">
                  {s.ici ? <span className="font-semibold text-emerald-300">{tk("ici")}</span> : tk("vu", { quand: depuis(s.vuLe, fr ? "fr" : "en") })}
                  {" · "}
                  {tk("depuis", { jour: jour(s.creeLe) })}
                </div>
              </div>
              {!s.ici && (
                <button type="button" disabled={!!occupe} onClick={() => void coupe({ action: "deconnecte", id: s.id })} className="min-h-[36px] shrink-0 rounded-lg px-2.5 text-[13px] font-medium text-white/70 transition hover:bg-white/10 hover:text-white disabled:opacity-50 max-lg:min-h-[44px]">
                  {tk("deconnecte")}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {autres > 1 && (
        <div className="border-t border-white/5 py-3">
          <button type="button" disabled={!!occupe} onClick={() => void coupe({ action: "autres" })} className="min-h-[40px] w-full rounded-lg bg-red-500/15 px-3 text-sm font-medium text-red-300 ring-1 ring-red-500/30 transition hover:bg-red-500/25 disabled:opacity-50 max-lg:min-h-[44px]">
            {tk("tous", { count: autres })}
          </button>
        </div>
      )}
    </div>
  );
}
