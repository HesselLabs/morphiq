import { RefreshCw, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { check } from "@tauri-apps/plugin-updater";
import { isTauri } from "@tauri-apps/api/core";
import { version } from "../../../package.json";
import { useI18n, type StringKey } from "../../lib/i18n";
import { UpdateStore } from "../../stores/update-store";
import { useAnalysisStore } from "../../stores/analysis-store";

const phaseLabels = {
  idle: "updateReady", checking: "updateChecking", current: "updateCurrent",
  available: "updateAvailable", downloading: "updateDownloading", installing: "updateInstalling",
  checkError: "updateCheckError", installError: "updateInstallError",
} satisfies Record<string, StringKey>;

export function UpdateControl() {
  const { t } = useI18n();
  const { state: analysis } = useAnalysisStore();
  const store = useMemo(() => new UpdateStore(version, {
    getItem: (key) => localStorage.getItem(key),
    setItem: (key, value) => localStorage.setItem(key, value),
    removeItem: (key) => localStorage.removeItem(key),
  }, () => check({ timeout: 20_000 })), []);
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const dialog = useRef<HTMLDialogElement>(null);
  const [saved, setSaved] = useState(false);
  const busy = state.phase === "downloading" || state.phase === "installing";
  const native = isTauri();

  useEffect(() => {
    if (!native || !state.automatic) return;
    const startup = window.setTimeout(() => void store.check(), 10_000);
    const interval = window.setInterval(() => void store.check(), 6 * 60 * 60 * 1000);
    return () => { clearTimeout(startup); clearInterval(interval); };
  }, [native, state.automatic, store]);

  useEffect(() => {
    if (state.open && native) dialog.current?.showModal();
    else dialog.current?.close();
  }, [state.open, native]);

  useEffect(() => { setSaved(false); }, [state.open, analysis.revision]);

  return <>
    <button className="toolbar-icon-button update-trigger" disabled={!native}
      title={t("appUpdates")} aria-label={t("appUpdates")} onClick={store.show}>
      <RefreshCw size={17} />
      {state.availableVersion && <span className="update-trigger__dot" />}
    </button>
    <dialog ref={dialog} className="update-dialog" aria-labelledby="update-title"
      onCancel={(event) => { event.preventDefault(); store.close(); }}
      onKeyDown={(event) => event.stopPropagation()}>
      <header className="update-dialog__header">
        <div><h2 id="update-title">{t(state.release ? (state.release.updated ? "updateSuccess" : "updateWhatsNew") : "appUpdates")}</h2>
          <span>{t("currentVersion")} {state.version}</span></div>
        <button className="toolbar-icon-button" disabled={busy} aria-label={t("updateClose")} onClick={store.close}><X size={17} /></button>
      </header>
      {state.release ? <>
        <p className="update-notes">{state.release.notes || t("releaseNotes011")}</p>
        <div className="update-dialog__actions"><button onClick={store.close}>{t("updateGotIt")}</button></div>
      </> : <>
        <label className="update-preference"><input type="checkbox" checked={state.automatic}
          onChange={(event) => store.setAutomatic(event.target.checked)} />{t("updateAutomatic")}</label>
        <p className="update-hint">{t("updateNetworkHint")}</p>
        <p role="status" aria-live="polite">{t(phaseLabels[state.phase])}{state.availableVersion && ` · ${state.availableVersion}`}</p>
        {state.availableVersion && <p className="update-notes">{state.notes || t("updateNoNotes")}</p>}
        {busy && <progress aria-label={t("updateDownloading")} max={state.total || 1}
          value={state.total ? Math.min(state.downloaded, state.total) : undefined} />}
        {state.availableVersion && <p className="update-hint">{t("updateRestartHint")}</p>}
        {state.availableVersion && analysis.opened && <label className="update-preference"><input type="checkbox"
          checked={saved} disabled={busy} onChange={(event) => setSaved(event.target.checked)} />{t("updateSavedConfirmation")}</label>}
        <div className="update-dialog__actions">
          <button disabled={busy || state.phase === "checking"} onClick={() => void store.check(true)}>{t("updateCheckNow")}</button>
          {state.availableVersion && <button className="update-install" disabled={busy || state.phase === "checking" || analysis.processingState === "processing" || analysis.processingState === "loading" || (!!analysis.opened && !saved)}
            onClick={() => void store.install()}>{t("updateInstall")}</button>}
          <button disabled={busy} onClick={store.close}>{t("updateClose")}</button>
        </div>
      </>}
    </dialog>
  </>;
}
