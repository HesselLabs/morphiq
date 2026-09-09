import { CheckCircle2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { PanelSection } from "../../components/controls/PanelSection";
import { SegmentedControl } from "../../components/controls/SegmentedControl";
import { useI18n } from "../../lib/i18n";
import {
  bestScaleDisplay,
  formatValue,
  lineLength,
  scaleFromLine,
  toMeters,
  unitSymbol,
} from "../../lib/units";
import { useAnalysisStore } from "../../stores/analysis-store";
import type { LengthUnit } from "../../types/analysis";

type CalibrationTab = "metadata" | "manual" | "scaleLine";
type PhysicalUnit = Exclude<LengthUnit, "px">;

export function CalibrationPanel() {
  const { t } = useI18n();
  const {
    state,
    patchConfig,
    setInteractionMode,
    setCalibrationLine,
  } = useAnalysisStore();
  const [tab, setTab] = useState<CalibrationTab>("metadata");
  const [manualValue, setManualValue] = useState(0.01);
  const [manualUnit, setManualUnit] = useState<PhysicalUnit>("um");
  const [actualLength, setActualLength] = useState(1);
  const [lineUnit, setLineUnit] = useState<PhysicalUnit>("um");
  const config = state.config;
  const suggestion = state.opened?.image.metadataCalibration;
  const measuredPixels = state.calibrationLine
    ? lineLength(state.calibrationLine)
    : 0;
  const lineScale = state.calibrationLine
    ? scaleFromLine(state.calibrationLine, actualLength, lineUnit)
    : null;
  const lineScaleDisplay = useMemo(
    () => (lineScale ? bestScaleDisplay(lineScale) : null),
    [lineScale],
  );

  useEffect(() => {
    if (tab !== "scaleLine" && state.interactionMode === "calibration") {
      setInteractionMode("pan");
    }
  }, [tab, state.interactionMode, setInteractionMode]);

  if (!config || !state.opened) return null;

  const applyCalibration = (
    metersPerPixel: number,
    displayUnit: PhysicalUnit,
    source: string,
  ) => {
    if (!Number.isFinite(metersPerPixel) || metersPerPixel <= 0) return;
    patchConfig({
      calibration: {
        metersPerPixel,
        displayUnit,
        confirmed: true,
        source,
      },
    });
    setInteractionMode("pan");
  };

  return (
    <PanelSection
      title={t("calibration")}
      trailing={
        config.calibration.confirmed ? (
          <CheckCircle2 className="success-icon" size={14} />
        ) : null
      }
    >
      <SegmentedControl<CalibrationTab>
        label={t("calibration")}
        value={tab}
        onChange={setTab}
        options={[
          { value: "metadata", label: t("metadata") },
          { value: "manual", label: t("manual") },
          { value: "scaleLine", label: t("scaleLine") },
        ]}
      />

      {tab === "metadata" && (
        <div className="calibration-content">
          {suggestion ? (
            <>
              <p className="compact-note">{t("detectedScale")}</p>
              <div className="result-line">
                <span>{suggestion.source}</span>
                <strong>
                  {formatValue(suggestion.displayValue)} {unitSymbol(suggestion.displayUnit)} / px
                </strong>
              </div>
              <button
                className="primary-button full-width"
                onClick={() =>
                  applyCalibration(
                    suggestion.metersPerPixel,
                    suggestion.displayUnit as PhysicalUnit,
                    suggestion.source,
                  )
                }
              >
                {t("apply")}
              </button>
            </>
          ) : (
            <p className="compact-note">{t("noMetadataScale")}</p>
          )}
        </div>
      )}

      {tab === "manual" && (
        <div className="calibration-content">
          <label className="field-label" htmlFor="manual-scale">
            {t("manualScale")}
          </label>
          <div className="compound-field">
            <input
              id="manual-scale"
              type="number"
              min="0"
              step="any"
              value={manualValue}
              onChange={(event) => setManualValue(event.currentTarget.valueAsNumber)}
            />
            <select
              value={manualUnit}
              onChange={(event) => setManualUnit(event.target.value as PhysicalUnit)}
            >
              <option value="nm">nm / px</option>
              <option value="um">µm / px</option>
              <option value="mm">mm / px</option>
            </select>
          </div>
          <button
            className="primary-button full-width"
            disabled={!Number.isFinite(manualValue) || manualValue <= 0}
            onClick={() =>
              applyCalibration(
                toMeters(manualValue, manualUnit),
                manualUnit,
                "manual pixel scale",
              )
            }
          >
            {t("apply")}
          </button>
        </div>
      )}

      {tab === "scaleLine" && (
        <div className="calibration-content">
          <button
            className={
              state.interactionMode === "calibration"
                ? "mode-button is-active"
                : "mode-button"
            }
            onClick={() => setInteractionMode("calibration")}
          >
            {t("drawScaleLine")}
          </button>
          <div className="field-row">
            <span>{t("measuredLine")}</span>
            <strong>{formatValue(measuredPixels, 1)} px</strong>
          </div>
          <div className="field-row field-row--input">
            <label htmlFor="actual-length">{t("actualLength")}</label>
            <span className="compound-field compound-field--short">
              <input
                id="actual-length"
                type="number"
                min="0"
                step="any"
                value={actualLength}
                onChange={(event) => setActualLength(event.currentTarget.valueAsNumber)}
              />
              <select
                value={lineUnit}
                onChange={(event) => setLineUnit(event.target.value as PhysicalUnit)}
              >
                <option value="nm">nm</option>
                <option value="um">µm</option>
                <option value="mm">mm</option>
              </select>
            </span>
          </div>
          <div className="result-line">
            <span>{t("calculated")}</span>
            <strong>
              {lineScaleDisplay
                ? `${formatValue(lineScaleDisplay.value)} ${unitSymbol(lineScaleDisplay.unit)} / px`
                : "—"}
            </strong>
          </div>
          <div className="button-row">
            <button
              className="primary-button"
              disabled={!lineScale}
              onClick={() =>
                lineScale && applyCalibration(lineScale, lineUnit, "scale line")
              }
            >
              {t("apply")}
            </button>
            <button
              onClick={() => {
                setCalibrationLine(null);
                setInteractionMode("pan");
              }}
            >
              {t("cancel")}
            </button>
          </div>
        </div>
      )}
    </PanelSection>
  );
}
