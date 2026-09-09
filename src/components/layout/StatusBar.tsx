import { useI18n } from "../../lib/i18n";
import { version } from "../../../package.json";
import { bestScaleDisplay, formatValue, unitSymbol } from "../../lib/units";
import { useAnalysisStore } from "../../stores/analysis-store";

export function StatusBar() {
  const { t } = useI18n();
  const { state } = useAnalysisStore();
  if (!state.opened) {
    return (
      <footer className="status-bar">
        <span>{t("appName")} {version}</span>
        <span className="status-bar__spacer" />
        <span>{state.processingState === "loading" ? t("loading") : t("ready")}</span>
      </footer>
    );
  }
  const { image } = state.opened;
  const calibration = state.config?.calibration;
  const scale =
    calibration?.confirmed && calibration.metersPerPixel
      ? bestScaleDisplay(calibration.metersPerPixel)
      : null;
  const color = image.channels === 1 ? t("grayscale") : image.channels === 3 ? "RGB" : "RGBA";
  const status =
    state.processingState === "processing"
      ? t("processing")
      : state.processingState === "error"
        ? t("error")
        : t("ready");
  return (
    <footer className="status-bar">
      <span>{image.width} × {image.height}</span>
      <span>{image.bitDepth}-bit {color}</span>
      <span>
        {scale
          ? `${formatValue(scale.value)} ${unitSymbol(scale.unit)}/px`
          : t("scaleUnset")}
      </span>
      <span>{Math.round(state.zoomPercent)}%</span>
      <span>{state.result?.statistics.objects ?? 0} {t("objectCountSuffix")}</span>
      <span className="status-bar__spacer" />
      <span className={`status-state status-state--${state.processingState}`}>{status}</span>
    </footer>
  );
}
