import { useCallback, useEffect, useState, type CSSProperties } from "react";
import { AnalysisControls } from "../features/segmentation/AnalysisControls";
import { ResultsPanel } from "../features/measurement/ResultsPanel";
import { ImageViewer } from "../components/image-viewer/ImageViewer";
import { RightPanelResizer } from "../components/layout/RightPanelResizer";
import { StatusBar } from "../components/layout/StatusBar";
import { Toolbar } from "../components/layout/Toolbar";
import { useAnalysisStore } from "../stores/analysis-store";
import { createVisualQaFixture } from "../lib/demo";
import { useI18n } from "../lib/i18n";
import {
  RIGHT_PANEL_STORAGE_KEY,
  normalizeStoredRightPanelWidth,
} from "../lib/panel-layout";

function initialRightPanelWidth(): number {
  try {
    return normalizeStoredRightPanelWidth(
      window.localStorage.getItem(RIGHT_PANEL_STORAGE_KEY),
    );
  } catch {
    return normalizeStoredRightPanelWidth(null);
  }
}

export function App() {
  const { t } = useI18n();
  const { state, openPath, setNotice, loadFixture } = useAnalysisStore();
  const [rightPanelWidth, setRightPanelWidth] = useState(initialRightPanelWidth);

  const commitRightPanelWidth = useCallback((nextWidth: number) => {
    setRightPanelWidth(nextWidth);
    try {
      window.localStorage.setItem(RIGHT_PANEL_STORAGE_KEY, String(nextWidth));
    } catch {
      // The resized panel remains active for this session when storage is unavailable.
    }
  }, []);

  useEffect(() => {
    if (
      import.meta.env.DEV &&
      new URLSearchParams(window.location.search).has("visual-qa") &&
      !state.opened
    ) {
      const fixture = createVisualQaFixture();
      loadFixture(fixture.opened, fixture.result);
    }
  }, [state.opened, loadFixture]);

  useEffect(() => {
    if (!("__TAURI_INTERNALS__" in window)) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void import("@tauri-apps/api/webview").then(async ({ getCurrentWebview }) => {
      const stop = await getCurrentWebview().onDragDropEvent((event) => {
        if (event.payload.type === "drop") {
          const path = event.payload.paths[0];
          if (path) void openPath(path);
        }
      });
      if (disposed) stop();
      else unlisten = stop;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [openPath]);

  useEffect(() => {
    if (!state.notice) return;
    const timer = window.setTimeout(() => setNotice(null), 2600);
    return () => window.clearTimeout(timer);
  }, [state.notice, setNotice]);

  const workspaceStyle = state.opened
    ? ({ "--right-panel-width": `${rightPanelWidth}px` } as CSSProperties)
    : undefined;

  return (
    <div className="app-shell">
      <Toolbar />
      <div
        className={state.opened ? "workspace" : "workspace workspace--empty"}
        style={workspaceStyle}
      >
        {state.opened && <AnalysisControls />}
        <ImageViewer />
        {state.opened && <ResultsPanel />}
        {state.opened && (
          <RightPanelResizer
            width={rightPanelWidth}
            label={t("resizeAnalysisPanel")}
            onCommit={commitRightPanelWidth}
          />
        )}
        {state.error && (
          <div className="error-banner" role="alert">
            <strong>{t("unableAnalysis")}</strong>
            <span>{state.error}</span>
          </div>
        )}
        {state.notice && <div className="toast">{state.notice}</div>}
      </div>
      <StatusBar />
    </div>
  );
}
