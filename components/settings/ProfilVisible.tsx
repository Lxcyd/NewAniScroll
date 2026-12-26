import { useSession } from "next-auth/react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { notify } from "@/lib/notifications/noticeStore";
import { visibilityOf, visibilitySetting, type Visibility } from "@/lib/profile/visibility";
import { Carte, Choix, Ligne } from "./Lignes";

/** Qui voit mon profil. Vaut pour tout compte, AniList ou non. */
export default function ProfilVisible() {
  const { t } = useTranslation();
  const { data: session }: any = useSession();
  const name: string | undefined = session?.user?.name;
  const [qui, setQui] = useState<Visibility>("public");
  const [reglages, setReglages] = useState<any>(null);
  const [occupe, setOccupe] = useState(false);
  useEffect(() => {
    if (!name) return;
    let la = true;
    fetch(`/api/user/profile?name=${encodeURIComponent(name)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((u) => {
        if (!la || !u) return;
        setReglages(u.setting || {});
        setQui(visibilityOf(u.setting));
      })
      .catch(() => {});
    return () => {
      la = false;
    };
  }, [name]);

  const change = async (v: Visibility) => {
    if (!name || occupe || v === qui) return;
    const avant = qui;
    setQui(v);
    setOccupe(true);
    try {
      const settings = { ...(reglages || {}), ...visibilitySetting(v) };
      const r = await fetch("/api/user/profile", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, settings }) });
      if (!r.ok) throw new Error();
      setReglages(settings);
    } catch {
      setQui(avant);
      notify.error(t("settings.profile.saveError"));
    } finally {
      setOccupe(false);
    }
  };
  if (!session?.user?.token && !session?.user?.uid) return null;
  return (
    <div className="mt-4" data-profil-visible="">
      <Carte>
        <Ligne large titre={t("settings.profile.title")} desc={t(`settings.profile.visibility.${qui}Desc`)}>
          <Choix label={t("settings.profile.title")} value={qui} disabled={occupe} onChange={(v) => void change(v)} options={(["public", "friends", "private"] as const).map((v) => ({ value: v, label: t(`settings.profile.visibility.${v}`) }))} />
        </Ligne>
      </Carte>
    </div>
  );
}
