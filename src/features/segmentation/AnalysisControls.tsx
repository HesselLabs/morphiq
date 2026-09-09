import { AlertTriangle, Crop, RotateCcw } from "lucide-react";
import { PanelSection } from "../../components/controls/PanelSection";
import { SegmentedControl } from "../../components/controls/SegmentedControl";
import { useI18n } from "../../lib/i18n";
import { recommendedPreset } from "../../lib/presets";
import { isHighlyFragmented, isVerySparseResult } from "../../lib/segmentation";
import { unitSymbol } from "../../lib/units";
import { useAnalysisStore } from "../../stores/analysis-store";
import type {
  AnalysisTarget,
  BackgroundCorrection,
  ForegroundMode,
  ThresholdMethod,
} from "../../types/analysis";
import { CalibrationPanel } from "../calibration/CalibrationPanel";

function optionalNumber(
  value: string,
  minimum = 0,
  maximum = Number.POSITIVE_INFINITY,
): number | null {
  if (value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= minimum && parsed <= maximum
    ? parsed
    : null;
}

export function AnalysisControls() {
  const { t } = useI18n();
  const {
    state,
    patchConfig,
    setInteractionMode,
    focusRoi,
    setNotice,
  } = useAnalysisStore();
  const config = state.config;
  const opened = state.opened;
  if (!config || !opened) return <aside className="left-panel left-panel--empty" />;

  const diameterUnit = config.calibration.confirmed
    ? unitSymbol(config.calibration.displayUnit)
    : "px";
  const roiPixels = config.roi
    ? config.roi.width * config.roi.height
    : opened.image.width * opened.image.height;
  const showFragmentationAdvisory = isHighlyFragmented(
    state.result?.measurements ?? [],
    roiPixels,
  );
  const showSparseAdvisory = state.result
    ? isVerySparseResult(
        state.result.statistics.objects,
        state.result.statistics.areaFractionPercent,
      )
    : false;
  const preset = recommendedPreset(config.targetType);
  const usesSensitivity =
    config.thresholdMethod === "adaptive" ||
    config.thresholdMethod === "localContrast";
  const applyLocalContrast = () =>
    patchConfig({
      thresholdMethod: "localContrast",
      adaptiveSensitivity: 0.5,
      backgroundCorrection: "off",
      opening: Math.max(1, config.opening),
    });

  return (
    <aside className="left-panel" aria-label={t("analysisControls")}>
      <PanelSection title={t("image")}>
        <div className="image-file" title={opened.image.path}>
          {opened.image.filename}
        </div>
        <div className="button-row">
          <button
            className={state.interactionMode === "roi" ? "is-active" : ""}
            onClick={() => setInteractionMode("roi")}
          >
            <Crop size={14} /> {t("setRoi")}
          </button>
          {config.roi && (
            <button onClick={() => patchConfig({ roi: null })} title={t("resetRoi")}>
              <RotateCcw size={14} />
            </button>
          )}
        </div>
        {config.roi && (
          <div className="roi-summary">
            <span>
              {config.roi.width} × {config.roi.height} px
            </span>
            <button className="text-button" onClick={focusRoi}>
              {t("cropToRoi")}
            </button>
          </div>
        )}
      </PanelSection>

      <CalibrationPanel />

      <PanelSection title={t("target")}>
        <select
          className="full-width"
          value={config.targetType}
          onChange={(event) =>
            patchConfig({ targetType: event.target.value as AnalysisTarget })
          }
        >
          <option value="particle">{t("particle")}</option>
          <option value="pore">{t("pore")}</option>
          <option value="dispersedPhase">{t("dispersedPhase")}</option>
          <option value="agglomerate">{t("agglomerate")}</option>
          <option value="custom">{t("custom")}</option>
        </select>
        {config.targetType === "custom" && (
          <input
            className="full-width"
            value={config.customTargetLabel}
            onChange={(event) =>
              patchConfig({ customTargetLabel: event.target.value })
            }
            aria-label={t("customTargetLabel")}
          />
        )}
        <p className="compact-note">{t("targetSemanticsHint")}</p>
        {preset ? (
          <div className="preset-row">
            <span>{t("recommendedPreset")}</span>
            <button
              className="text-button"
              onClick={() => {
                patchConfig(preset);
                setNotice(t("presetApplied"));
              }}
            >
              {t("applyPreset")}
            </button>
          </div>
        ) : (
          <p className="control-hint">{t("noCustomPreset")}</p>
        )}
      </PanelSection>

      <PanelSection title={t("segmentation")}>
        <SegmentedControl
          label={t("foregroundPolarity")}
          value={config.foregroundMode}
          onChange={(foregroundMode: ForegroundMode) =>
            patchConfig({ foregroundMode })
          }
          options={[
            { value: "dark", label: t("dark") },
            { value: "bright", label: t("bright") },
          ]}
        />
        <SegmentedControl
          label={t("thresholdMethod")}
          value={config.thresholdMethod}
          onChange={(thresholdMethod: ThresholdMethod) =>
            patchConfig(
              thresholdMethod === "adaptive" || thresholdMethod === "localContrast"
                ? { thresholdMethod, backgroundCorrection: "off" }
                : { thresholdMethod },
            )
          }
          options={[
            { value: "otsu", label: t("otsu") },
            { value: "adaptive", label: t("adaptive") },
            { value: "localContrast", label: t("localContrast") },
            { value: "manual", label: t("manual") },
          ]}
        />
        <label className="slider-control">
          <span>
            {usesSensitivity
              ? t("sensitivity")
              : t("threshold")}
            <output>
              {Math.round(
                (usesSensitivity
                  ? config.adaptiveSensitivity
                  : config.thresholdMethod === "otsu"
                    ? state.result?.appliedThreshold ?? config.thresholdValue
                    : config.thresholdValue) * 100,
              )}%
            </output>
          </span>
          <input
            type="range"
            min="0"
            max="100"
            value={Math.round(
              (usesSensitivity
                ? config.adaptiveSensitivity
                : config.thresholdValue) * 100,
            )}
            disabled={config.thresholdMethod === "otsu"}
            onChange={(event) => {
              const value = Number(event.target.value) / 100;
              patchConfig(
                usesSensitivity
                  ? { adaptiveSensitivity: value }
                  : { thresholdValue: value },
              );
            }}
          />
        </label>
        {config.thresholdMethod === "adaptive" && (
          <p className="control-hint">{t("adaptiveHint")}</p>
        )}
        {config.thresholdMethod === "localContrast" && (
          <p className="control-hint">{t("localContrastHint")}</p>
        )}
        <label className="slider-control">
          <span>
            {t("smoothing")}
            <output>{config.smoothing}</output>
          </span>
          <input
            type="range"
            min="0"
            max="5"
            value={config.smoothing}
            onChange={(event) => patchConfig({ smoothing: Number(event.target.value) })}
          />
        </label>
        <div className="field-row field-row--input">
          <label htmlFor="background-correction">{t("backgroundCorrection")}</label>
          <select
            id="background-correction"
            value={config.backgroundCorrection}
            disabled={usesSensitivity}
            onChange={(event) =>
              patchConfig({
                backgroundCorrection: event.target.value as BackgroundCorrection,
              })
            }
          >
            <option value="off">{t("off")}</option>
            <option value="light">{t("light")}</option>
          </select>
        </div>
        {showFragmentationAdvisory && (
          <div className="analysis-advisory" role="status">
            <AlertTriangle size={15} />
            <p>{t("fragmentedWarning")}</p>
            {config.thresholdMethod !== "localContrast" && (
              <button
                className="text-button"
                onClick={applyLocalContrast}
              >
                {t("tryLocalContrast")}
              </button>
            )}
          </div>
        )}
        {!showFragmentationAdvisory && showSparseAdvisory && (
          <div className="analysis-advisory" role="status">
            <AlertTriangle size={15} />
            <p>{t("sparseWarning")}</p>
            {config.thresholdMethod !== "localContrast" && (
              <button className="text-button" onClick={applyLocalContrast}>
                {t("tryLocalContrast")}
              </button>
            )}
          </div>
        )}
      </PanelSection>

      <PanelSection title={t("cleanup")} defaultOpen={false}>
        <label className="slider-control">
          <span>
            {t("noiseRemoval")}
            <output>{config.opening}</output>
          </span>
          <input
            type="range"
            min="0"
            max="3"
            value={config.opening}
            onChange={(event) => patchConfig({ opening: Number(event.target.value) })}
          />
          <small>{t("openingName")}</small>
        </label>
        <label className="slider-control">
          <span>
            {t("gapFilling")}
            <output>{config.closing}</output>
          </span>
          <input
            type="range"
            min="0"
            max="3"
            value={config.closing}
            onChange={(event) => patchConfig({ closing: Number(event.target.value) })}
          />
          <small>{t("closingName")}</small>
        </label>
      </PanelSection>

      <PanelSection title={t("objectFilters")}>
        <div className="field-row field-row--input">
          <label htmlFor="min-size">{t("minDiameter")}</label>
          <span className="unit-input">
            <input
              id="min-size"
              type="number"
              min="0"
              step="any"
              placeholder="0"
              value={config.minDiameter ?? ""}
              onChange={(event) =>
                patchConfig({ minDiameter: optionalNumber(event.target.value) })
              }
            />
            <span>{diameterUnit}</span>
          </span>
        </div>
        <div className="field-row field-row--input">
          <label htmlFor="max-size">{t("maxDiameter")}</label>
          <span className="unit-input">
            <input
              id="max-size"
              type="number"
              min="0"
              step="any"
              placeholder={t("any")}
              value={config.maxDiameter ?? ""}
              onChange={(event) =>
                patchConfig({ maxDiameter: optionalNumber(event.target.value) })
              }
            />
            <span>{diameterUnit}</span>
          </span>
        </div>
        <div className="filter-group-label">{t("shapeFilters")}</div>
        <div className="field-row field-row--input">
          <label htmlFor="min-circularity">{t("minCircularity")}</label>
          <span className="unit-input">
            <input
              id="min-circularity"
              type="number"
              min="0"
              max="1"
              step="0.05"
              placeholder={t("any")}
              value={config.minCircularity ?? ""}
              onChange={(event) =>
                patchConfig({
                  minCircularity: optionalNumber(event.target.value, 0, 1),
                })
              }
            />
            <span>0–1</span>
          </span>
        </div>
        <div className="field-row field-row--input">
          <label htmlFor="max-aspect-ratio">{t("maxAspectRatio")}</label>
          <span className="unit-input">
            <input
              id="max-aspect-ratio"
              type="number"
              min="1"
              step="0.1"
              placeholder={t("any")}
              value={config.maxAspectRatio ?? ""}
              onChange={(event) =>
                patchConfig({
                  maxAspectRatio: optionalNumber(event.target.value, 1),
                })
              }
            />
            <span>×</span>
          </span>
        </div>
        <p className="control-hint">{t("shapeFilterReliabilityNote")}</p>
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={config.excludeBorder}
            onChange={(event) => patchConfig({ excludeBorder: event.target.checked })}
          />
          <span>{t("excludeBorder")}</span>
        </label>
      </PanelSection>
    </aside>
  );
}
