import {
  BoxSelect,
  Download,
  FolderOpen,
  Maximize,
  Moon,
  Save,
  Sun,
} from "lucide-react";
import { open, save } from "@tauri-apps/plugin-dialog";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "../../lib/i18n";
import { unmodifiedAppShortcut } from "../../lib/keyboard";
import { api } from "../../lib/tauri";
import { useAnalysisStore } from "../../stores/analysis-store";
import type { ReportFormat, ThemeMode, ViewerMode } from "../../types/analysis";
import { BrandMark } from "./BrandMark";
import { UpdateControl } from "../../features/updates/UpdateControl";

export function Toolbar() {
  const { locale, setLocale, t } = useI18n();
  const {
    state,
    openPath,
    openSessionPath,
    setViewerMode,
    fitImage,
    actualSize,
    setTheme,
    setNotice,
  } = useAnalysisStore();
  const [exportOpen, setExportOpen] = useState(false);
  const [openMenu, setOpenMenu] = useState(false);
  const exportRef = useRef<HTMLDivElement>(null);

  const chooseImage = async () => {
    setOpenMenu(false);
    const selected = await open({
      multiple: false,
      filters: [
        {
          name: t("microscopyImages"),
          extensions: ["tif", "tiff", "png", "jpg", "jpeg", "bmp", "webp"],
        },
      ],
    });
    if (typeof selected === "string") await openPath(selected);
  };

  const chooseSession = async () => {
    setOpenMenu(false);
    const selected = await open({
      multiple: false,
      filters: [{ name: t("morphiqSession"), extensions: ["json"] }],
    });
    if (typeof selected === "string") await openSessionPath(selected);
  };

  const saveCurrentSession = async () => {
    if (!state.opened) return;
    const path = await save({
      defaultPath: `${state.opened.image.filename}.morphiq.json`,
      filters: [{ name: t("morphiqSession"), extensions: ["json"] }],
    });
    if (path) {
      await api.saveSession(state.opened.sessionId, path);
      setNotice(t("sessionSaved"));
    }
  };

  const exportCsv = async () => {
    if (!state.opened || !state.result) return;
    setExportOpen(false);
    const path = await save({
      defaultPath: "measurements.csv",
      filters: [{ name: t("csvFile"), extensions: ["csv"] }],
    });
    if (path) {
      await api.exportCsv(state.opened.sessionId, path);
      setNotice(t("exportComplete"));
    }
  };

  const exportOverlay = async () => {
    if (!state.opened || !state.result) return;
    setExportOpen(false);
    const path = await save({
      defaultPath: "overlay.png",
      filters: [{ name: t("pngFile"), extensions: ["png"] }],
    });
    if (path) {
      await api.exportOverlay(state.opened.sessionId, path, true, true);
      setNotice(t("exportComplete"));
    }
  };

  const exportReport = async (format: ReportFormat) => {
    if (!state.opened || !state.result) return;
    setExportOpen(false);
    const extension = format === "docx" ? "docx" : "pdf";
    const imageStem = state.opened.image.filename.replace(/\.[^.]+$/, "");
    const path = await save({
      defaultPath: `${imageStem}-analysis-report.${extension}`,
      filters: [
        {
          name: format === "docx" ? t("docxFile") : t("pdfFile"),
          extensions: [extension],
        },
      ],
    });
    if (path) {
      await api.exportReport(state.opened.sessionId, path, format, locale);
      setNotice(t("exportComplete"));
    }
  };

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (document.querySelector("dialog[open]")) return;
      const command = event.ctrlKey || event.metaKey;
      if (command && event.key.toLowerCase() === "o") {
        event.preventDefault();
        void (event.shiftKey ? chooseSession() : chooseImage());
      } else if (command && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void saveCurrentSession();
      } else if (command && event.key.toLowerCase() === "e") {
        event.preventDefault();
        setExportOpen(true);
      } else if (!command) {
        const shortcut = unmodifiedAppShortcut(
          event.key,
          event.target,
          event.isComposing,
        );
        if (shortcut === "fit") fitImage();
        else if (shortcut) setViewerMode(shortcut);
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  });

  useEffect(() => {
    if (!exportOpen) return;
    const close = (event: PointerEvent) => {
      if (!exportRef.current?.contains(event.target as Node)) setExportOpen(false);
    };
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [exportOpen]);

  const cycleTheme = () => {
    const next: Record<ThemeMode, ThemeMode> = {
      system: "dark",
      dark: "light",
      light: "system",
    };
    setTheme(next[state.theme]);
  };

  return (
    <header className="toolbar">
      <div className="toolbar__brand">
        <BrandMark />
        <span>{t("appName")}</span>
      </div>
      <div className="toolbar__group toolbar__files">
        <div className="toolbar__popover-anchor">
          <button className="toolbar-button" onClick={() => setOpenMenu(!openMenu)}>
            <FolderOpen size={17} />
            <span>{t("open")}</span>
          </button>
          {openMenu && (
            <div className="toolbar-menu toolbar-menu--left">
              <button onClick={() => void chooseImage()}>{t("openImage")}</button>
              <button onClick={() => void chooseSession()}>{t("openSession")}</button>
            </div>
          )}
        </div>
        <button
          className="toolbar-button"
          disabled={!state.opened}
          onClick={() => void saveCurrentSession()}
        >
          <Save size={17} />
          <span>{t("saveSession")}</span>
        </button>
        <div className="toolbar__popover-anchor" ref={exportRef}>
          <button
            className="toolbar-button"
            disabled={!state.result}
            onClick={() => setExportOpen(!exportOpen)}
          >
            <Download size={17} />
            <span>{t("export")}</span>
          </button>
          {exportOpen && (
            <div className="toolbar-menu">
              <span className="toolbar-menu__label">{t("exportReportGroup")}</span>
              <button onClick={() => void exportReport("docx")}>
                {t("exportWordReport")}
              </button>
              <button onClick={() => void exportReport("pdf")}>
                {t("exportPdfReport")}
              </button>
              <span className="toolbar-menu__label">{t("exportAssetsGroup")}</span>
              <button onClick={() => void exportCsv()}>{t("exportCsv")}</button>
              <button onClick={() => void exportOverlay()}>
                {t("exportOverlay")}
              </button>
            </div>
          )}
        </div>
      </div>
      <div className="toolbar__spacer" />
      <div className="toolbar__view-group" aria-label={t("imageView")}>
        <button disabled={!state.opened} onClick={fitImage}>
          <Maximize size={15} /> {t("fit")}
        </button>
        <button disabled={!state.opened} onClick={actualSize}>
          {t("oneHundred")}
        </button>
        {(["original", "mask", "overlay"] as ViewerMode[]).map((mode) => (
          <button
            key={mode}
            disabled={!state.opened || (mode !== "original" && !state.result)}
            className={state.viewerMode === mode ? "is-selected" : ""}
            onClick={() => setViewerMode(mode)}
          >
            {t(mode)}
          </button>
        ))}
      </div>
      <div className="toolbar__spacer" />
      <button
        className="toolbar-icon-button toolbar-language-button"
        onClick={() => setLocale(locale === "en" ? "zh-CN" : "en")}
        title={`${t("language")}: ${locale === "en" ? t("english") : t("simplifiedChinese")}`}
        aria-label={`${t("language")}: ${locale === "en" ? t("english") : t("simplifiedChinese")}`}
      >
        {locale === "en" ? "EN" : "中"}
      </button>
      <UpdateControl />
      <button
        className="toolbar-icon-button"
        onClick={cycleTheme}
        title={`${t("theme")}: ${
          state.theme === "system"
            ? t("themeSystem")
            : state.theme === "light"
              ? t("themeLight")
              : t("themeDark")
        }`}
        aria-label={`${t("theme")}: ${
          state.theme === "system"
            ? t("themeSystem")
            : state.theme === "light"
              ? t("themeLight")
              : t("themeDark")
        }`}
      >
        {state.theme === "light" ? (
          <Sun size={17} />
        ) : state.theme === "dark" ? (
          <Moon size={17} />
        ) : (
          <BoxSelect size={17} />
        )}
      </button>
    </header>
  );
}
