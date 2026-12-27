import dynamic from "next/dynamic";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { exige } from "@/components/auth/Confirme";
import { pushKinds } from "@/lib/list/cloudSync";
import type { ImportResult } from "@/lib/list/importExport";
import { clearLocalList, useLocalList } from "@/lib/list/localList";
import { notify } from "@/lib/notifications/noticeStore";
import { restoreDefaultSettings } from "@/lib/prefs/resetSettings";
import { useUneSeule } from "@/lib/ui/uneSeule";
import { clearAllProgress } from "@/lib/watch/progress";
import { BTN, BTN_ROUGE, Carte, Choix, Fenetres, Ligne, Section } from "./Lignes";

const DangerConfirmModal = dynamic(() => import("@/components/shared/DangerConfirmModal"), { ssr: false });
// Charge au clic seulement.
const importExport = () => import("@/lib/list/importExport");
type Danger = "liste" | "historique" | "reglages";

export default function Donnees() {
  const { t } = useTranslation();
  const liste = useLocalList();
  const [mode, setMode] = useState<"merge" | "replace">("merge");
  const [pseudo, setPseudo] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [avance, setAvance] = useState<{ done: number; total: number } | null>(null);
  const [danger, setDanger] = useState<Danger | null>(null);
  useUneSeule(!!danger, () => setDanger(null));
  const fichier = useRef<HTMLInputElement>(null);
  /** Le mot de passe avant d'ecraser la liste ou l'historique, puis une heure tranquille. */
  const confirme = () => exige(String(t("auth.errors.generic")));
  const suit = (done: number, total: number) => setAvance({ done, total });
  const dit = (r: ImportResult) => notify.success(t("settings.list.importDone", { imported: r.imported, total: r.total }));

  const fais = async (f: () => Promise<void>, erreur: (e: any) => string) => {
    setOccupe(true);
    setAvance(null);
    try {
      await f();
    } catch (e) {
      notify.error(t(erreur(e)));
    } finally {
      setOccupe(false);
      setAvance(null);
    }
  };
  /* XML MyAnimeList, que lit AniList. Un titre sans numero MAL est passe, et compte. */
  const exporte = () =>
    fais(async () => {
      const r = await (await importExport()).downloadExportXml(suit);
      notify.success(r.skipped > 0 ? t("settings.list.exportDoneSkipped", { exported: r.exported, skipped: r.skipped }) : t("settings.list.exportDone", { exported: r.exported }));
    }, () => "settings.list.exportError");
  const importe = async (f: File) => {
    if (await confirme())
      await fais(async () => {
        const { readFileText, importFromMalXml, importFromJson } = await importExport();
        const texte = await readFileText(f);
        const xml = /\.xml(\.gz)?$/i.test(f.name) || texte.trimStart().startsWith("<");
        dit(xml ? await importFromMalXml(texte, mode, suit) : importFromJson(texte, mode));
      }, () => "settings.list.importError");
    if (fichier.current) fichier.current.value = "";
  };
  const importePseudo = async () => {
    if (!pseudo.trim() || !(await confirme())) return;
    await fais(async () => void dit(await (await importExport()).importFromAniListUsername(pseudo, mode)), (e) => (e?.message === "user-not-found" ? "settings.list.userNotFound" : "settings.list.importError"));
  };

  const detruit = async (quoi: Danger) => {
    setDanger(null);
    if (quoi === "liste") {
      clearLocalList();
      notify.success(t("settings.list.clearDone"));
    } else if (quoi === "historique") {
      clearAllProgress();
      // Tout de suite vers le compte : la personne peut fermer l'onglet juste apres.
      void pushKinds(["progress", "recent"]);
      notify.success(t("settings.advanced.clearHistoryDone"));
    } else {
      // On ATTEND l'envoi au compte avant de recharger, sinon la page y reprend ce qu'on efface.
      await restoreDefaultSettings();
      notify.success(t("settings.advanced.restoreDone"));
      setTimeout(() => window.location.reload(), 600);
    }
  };
  const demande = (quoi: Danger) => void confirme().then((ok) => ok && setDanger(quoi));
  const FENETRES: [Danger, string, string][] = [
    ["liste", "settings.list.clearConfirm", "settings.list.clearConfirmButton"],
    ["historique", "settings.advanced.clearHistoryConfirm", "settings.advanced.clearHistoryButton"],
    ["reglages", "settings.advanced.restoreConfirm", "settings.advanced.restoreButton"],
  ];

  return (
    <Section id="data" titre={t("settings.donnees.title")} desc={t("settings.donnees.desc", { count: liste.length })}>
      <Carte>
        <Ligne titre={t("settings.list.export")} desc={t("settings.list.exportDesc")}>
          <button type="button" onClick={() => void exporte()} disabled={!liste.length || occupe} className={BTN}>{t("settings.list.exportBouton")}</button>
        </Ligne>
      </Carte>
      <Carte titre={t("settings.donnees.importer")}>
        <Ligne large titre={t("settings.list.mode")} desc={t(mode === "merge" ? "settings.list.mergeDesc" : "settings.list.replaceDesc")}>
          <Choix label={t("settings.list.mode")} value={mode} onChange={setMode} options={[{ value: "merge", label: t("settings.list.merge") }, { value: "replace", label: t("settings.list.replace") }]} />
        </Ligne>
        <Ligne titre={t("settings.list.importFile")} desc={t("settings.list.importFileDesc")}>
          <button type="button" onClick={() => fichier.current?.click()} disabled={occupe} className={BTN}>{t("settings.list.choisir")}</button>
          <input ref={fichier} type="file" accept=".json,.xml,.gz,application/json,application/xml,application/gzip" className="hidden" onChange={(e) => e.target.files?.[0] && void importe(e.target.files[0])} />
        </Ligne>
        <Ligne large titre={t("settings.list.importPseudo")} desc={t("settings.list.importPseudoDesc")}>
          <input type="text" value={pseudo} onChange={(e) => setPseudo(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void importePseudo()} placeholder={t("settings.list.anilistUserPlaceholder")} aria-label={t("settings.list.importPseudo")} className="w-40 min-w-0 rounded-lg bg-white/10 px-3 py-2 text-sm outline-none ring-1 ring-white/10 focus:ring-action max-sm:w-auto max-sm:flex-1" />
          <button type="button" onClick={() => void importePseudo()} disabled={occupe || !pseudo.trim()} className={BTN}>{t("settings.list.importUser")}</button>
        </Ligne>
      </Carte>
      {avance && <p role="status" className="px-1 text-xs text-white/50">{t("settings.list.mapping", avance)}</p>}
      <Carte rouge titre={t("settings.donnees.danger")}>
        <Ligne titre={t("settings.list.clear")} desc={t("settings.list.clearDesc")}>
          <button type="button" data-danger="liste" onClick={() => demande("liste")} disabled={!liste.length} className={BTN_ROUGE}>{t("settings.donnees.supprimer")}</button>
        </Ligne>
        <Ligne titre={t("settings.advanced.clearHistory")} desc={t("settings.advanced.clearHistoryDesc")}>
          <button type="button" data-danger="historique" onClick={() => demande("historique")} className={BTN_ROUGE}>{t("settings.advanced.clearHistoryButton")}</button>
        </Ligne>
        <Ligne titre={t("settings.advanced.restore")} desc={t("settings.advanced.restoreDesc")}>
          <button type="button" data-danger="reglages" onClick={() => demande("reglages")} className={BTN_ROUGE}>{t("settings.advanced.restoreButton")}</button>
        </Ligne>
      </Carte>
      <Fenetres>
        {FENETRES.map(([quoi, cle, bouton]) => (
          <DangerConfirmModal key={quoi} open={danger === quoi} title={t(`${cle}Title`)} body={t(`${cle}Body`, { count: liste.length })} confirmLabel={t(bouton)} onConfirm={() => void detruit(quoi)} onCancel={() => setDanger(null)} />
        ))}
      </Fenetres>
    </Section>
  );
}
