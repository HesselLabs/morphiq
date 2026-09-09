import { lazy, Suspense, useMemo, useState, type CSSProperties } from "react";
import { percentileRank } from "../../lib/chart-data";
import { useI18n } from "../../lib/i18n";
import { formatValue } from "../../lib/units";
import { useAnalysisStore } from "../../stores/analysis-store";
import type { AnalysisTarget, ObjectMeasurement } from "../../types/analysis";
import type { AnalysisChartView } from "../../components/charts/AnalysisChart";

const AnalysisChart = lazy(() =>
  import("../../components/charts/AnalysisChart").then((module) => ({
    default: module.AnalysisChart,
  })),
);

function MeasurementRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="measurement-row">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function algorithmicExclusionText(
  reason: ObjectMeasurement["exclusionReason"],
  t: ReturnType<typeof useI18n>["t"],
) {
  switch (reason) {
    case "border":
      return t("excludedByBorder");
    case "belowCircularity":
      return t("excludedByCircularity");
    case "aboveAspectRatio":
      return t("excludedByAspectRatio");
    case "belowMinimum":
    case "aboveMaximum":
    default:
      return t("excludedBySize");
  }
}

function SummaryMetric({
  label,
  value,
  unit,
  primary = false,
  wide = false,
}: {
  label: string;
  value: string;
  unit?: string;
  primary?: boolean;
  wide?: boolean;
}) {
  const className = [
    "summary-metric",
    primary ? "summary-metric--primary" : "",
    wide ? "summary-metric--wide" : "",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <div className={className}>
      <span>{label}</span>
      <div>
        <strong>{value}</strong>
        {unit ? <small>{unit}</small> : null}
      </div>
    </div>
  );
}

function ObjectPosition({
  selected,
  includedDiameters,
}: {
  selected: ObjectMeasurement;
  includedDiameters: number[];
}) {
  const { t } = useI18n();
  const rank = percentileRank(includedDiameters, selected.equivalentDiameter);
  const min = includedDiameters.length > 0 ? Math.min(...includedDiameters) : 0;
  const max = includedDiameters.length > 0 ? Math.max(...includedDiameters) : 1;
  const range = max - min || 1;
  const position = Math.max(
    0,
    Math.min(100, ((selected.equivalentDiameter - min) / range) * 100),
  );
  const style = { "--object-position": `${position}%` } as CSSProperties;

  return (
    <section className="object-position" aria-label={t("distributionPosition")}>
      <div className="object-position__title">
        <span>{t("distributionPosition")}</span>
        <strong>{rank === null ? "—" : `${formatValue(rank, 0)}%`}</strong>
      </div>
      <div className="object-position__track" style={style}>
        <span className="object-position__marker" />
      </div>
      <div className="object-position__range">
        <span>{formatValue(min, 2)}</span>
        <span>{t("percentileRank")}</span>
        <span>{formatValue(max, 2)}</span>
      </div>
    </section>
  );
}

export function ResultsPanel() {
  const { locale, t } = useI18n();
  const { state, selectAt, setObjectExcluded, restoreObjects } = useAnalysisStore();
  const [bins, setBins] = useState<number | "auto">("auto");
  const [chartView, setChartView] = useState<AnalysisChartView>("histogram");
  const result = state.result;
  const config = state.config;
  const selected = state.selectedObject;
  const includedMeasurements = useMemo(
    () => result?.measurements.filter((item) => !item.excluded) ?? [],
    [result],
  );
  const includedDiameters = useMemo(
    () => includedMeasurements.map((item) => item.equivalentDiameter),
    [includedMeasurements],
  );
  const distributionTitle: Record<AnalysisTarget, string> = {
    particle: t("particleDistribution"),
    pore: t("poreDistribution"),
    dispersedPhase: t("dispersedPhaseDistribution"),
    agglomerate: t("agglomerateDistribution"),
    custom: t("customDistribution"),
  };

  if (!result || !config) return <aside className="right-panel right-panel--empty" />;

  const statistics = result.statistics;
  const excludedCount = Math.max(0, result.measurements.length - statistics.objects);
  const valueWithUnit = (value: number | null) =>
    `${formatValue(value)} ${statistics.diameterUnit}`;
  const clearSelection = () => {
    if (!state.opened) return;
    void selectAt(state.opened.image.width, state.opened.image.height);
  };

  return (
    <aside className="right-panel analysis-inspector" aria-label={t("analysisResults")}>
      <header className="analysis-inspector__header">
        <div className="right-panel__title">
          {selected ? `${t("object")} #${selected.id}` : t("analysisOverview")}
        </div>
        <div className="analysis-status-line">
          <span>{t("apparent2d")}</span>
          <span>{t("numberWeighted")}</span>
          <span className={config.calibration.confirmed ? "is-confirmed" : ""}>
            {config.calibration.confirmed ? t("calibrated") : t("scaleUnconfirmed")}
          </span>
        </div>
      </header>

      <div className="results-view-tabs" role="tablist" aria-label={t("analysisResults")}>
        <button
          role="tab"
          aria-selected={!selected}
          className={!selected ? "is-selected" : ""}
          onClick={clearSelection}
        >
          {t("analysisOverview")}
        </button>
        {selected ? (
          <button role="tab" aria-selected="true" className="is-selected">
            {t("object")} #{selected.id}
          </button>
        ) : null}
      </div>

      {selected ? (
        <div className="object-inspector__body">
          <section className="object-summary">
            <div className="object-summary__label">{t("equivalentDiameter")}</div>
            <div className="object-summary__value">
              <strong>{formatValue(selected.equivalentDiameter)}</strong>
              <span>{selected.diameterUnit}</span>
            </div>
            <div className={selected.excluded ? "object-state is-excluded" : "object-state"}>
              {selected.excluded ? t("excludedFromStatistics") : t("includedInStatistics")}
            </div>
          </section>

          <ObjectPosition selected={selected} includedDiameters={includedDiameters} />

          <section className="object-measurements">
            <div className="right-panel__title">{t("analysisDetails")}</div>
            <div className="measurement-list">
              <MeasurementRow
                label={t("area")}
                value={`${formatValue(selected.area)} ${selected.areaUnit}`}
              />
              <MeasurementRow
                label={t("perimeter")}
                value={`${formatValue(selected.perimeter)} ${selected.diameterUnit}`}
              />
              <MeasurementRow label={t("circularity")} value={formatValue(selected.circularity)} />
              <MeasurementRow label={t("aspectRatio")} value={formatValue(selected.aspectRatio)} />
              <MeasurementRow
                label={t("boundingBox")}
                value={`${formatValue(selected.bboxWidth)} × ${formatValue(selected.bboxHeight)} ${selected.diameterUnit}`}
              />
              <MeasurementRow
                label={t("centroid")}
                value={`${formatValue(selected.centroidX, 1)}, ${formatValue(selected.centroidY, 1)} px`}
              />
              <MeasurementRow
                label={t("touchesBorder")}
                value={selected.touchesBorder ? t("yes") : t("no")}
              />
            </div>
          </section>

          <div className="object-actions">
            {selected.excluded && selected.exclusionReason !== "manual" ? (
              <p className="compact-note">
                {algorithmicExclusionText(selected.exclusionReason, t)}
              </p>
            ) : (
              <button
                className="danger-outline-button"
                onClick={() =>
                  void setObjectExcluded(
                    selected.id,
                    selected.exclusionReason !== "manual",
                  )
                }
              >
                {selected.exclusionReason === "manual"
                  ? t("undoExclude")
                  : t("excludeFromStatistics")}
              </button>
            )}
            <button className="text-button" onClick={() => void restoreObjects()}>
              {t("restoreAll")}
            </button>
          </div>
          <p className="inspector-note">{t("exclusionSyncNote")}</p>
        </div>
      ) : (
        <>
          <section className="results-summary">
            <div className="results-summary__grid">
              <SummaryMetric
                primary
                label={t("d50")}
                value={formatValue(statistics.d50)}
                unit={statistics.diameterUnit}
              />
              <SummaryMetric
                label={t("areaFraction")}
                value={`${formatValue(statistics.areaFractionPercent, 2)}%`}
              />
              <SummaryMetric
                wide
                label={t("sizeRange")}
                value={`${formatValue(statistics.d10)}–${formatValue(statistics.d90)}`}
                unit={statistics.diameterUnit}
              />
              <SummaryMetric
                label={t("included")}
                value={statistics.objects.toLocaleString(
                  locale === "zh-CN" ? "zh-CN" : "en-US",
                )}
              />
              <SummaryMetric
                label={t("excluded")}
                value={excludedCount.toLocaleString(
                  locale === "zh-CN" ? "zh-CN" : "en-US",
                )}
              />
            </div>
            {statistics.objects === 0 ? <p className="inline-warning">{t("noObjects")}</p> : null}
            {statistics.objects > 0 && statistics.objects < 20 ? (
              <p className="inline-warning">{t("limitedCount")}</p>
            ) : null}
          </section>

          <section className="analysis-chart-section">
            <div className="analysis-chart-section__header">
              <div className="right-panel__title">
                {config.targetType === "custom" && config.customTargetLabel.trim()
                  ? locale === "zh-CN"
                    ? `${config.customTargetLabel.trim()}${t("sizeDistributionSuffix")}`
                    : `${config.customTargetLabel.trim()} ${t("sizeDistributionSuffix")}`
                  : distributionTitle[config.targetType]}
              </div>
              {chartView === "histogram" ? (
                <label className="chart-bin-select">
                  <span>{t("histogramBins")}</span>
                  <select
                    value={bins}
                    onChange={(event) =>
                      setBins(event.target.value === "auto" ? "auto" : Number(event.target.value))
                    }
                  >
                    <option value="auto">{t("auto")}</option>
                    {[10, 20, 30, 50].map((choice) => (
                      <option key={choice} value={choice}>
                        {choice}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
            </div>

            <div className="chart-view-tabs" role="tablist" aria-label={t("distribution")}>
              {(["histogram", "cumulative", "morphology"] as const).map((view) => (
                <button
                  key={view}
                  role="tab"
                  aria-selected={chartView === view}
                  className={chartView === view ? "is-selected" : ""}
                  onClick={() => setChartView(view)}
                >
                  {t(view)}
                </button>
              ))}
            </div>

            <Suspense fallback={<div className="analysis-chart-loading" aria-hidden="true" />}>
              <AnalysisChart
                view={chartView}
                measurements={result.measurements}
                statistics={statistics}
                bins={bins}
                locale={locale}
                t={t}
                onSelectObject={(object) => void selectAt(object.centroidX, object.centroidY)}
              />
            </Suspense>
            {chartView === "morphology" ? (
              <p className="chart-interaction-hint">{t("chartSelectHint")}</p>
            ) : null}
          </section>

          <details className="analysis-details">
            <summary>{t("analysisDetails")}</summary>
            <div className="measurement-list">
              <MeasurementRow label={t("mean")} value={valueWithUnit(statistics.mean)} />
              <MeasurementRow label={t("stdDev")} value={valueWithUnit(statistics.stdDev)} />
              <MeasurementRow
                label={t("appliedThreshold")}
                value={`${formatValue(result.appliedThreshold * 100, 1)}%`}
              />
              <MeasurementRow
                label={t("processingTime")}
                value={`${result.processingMs.toLocaleString()} ms`}
              />
              <MeasurementRow
                label={t("calibrationSource")}
                value={config.calibration.confirmed ? config.calibration.source : t("scaleUnconfirmed")}
              />
              <MeasurementRow
                label={t("analyzedRoi")}
                value={
                  config.roi
                    ? `${Math.round(config.roi.width)} × ${Math.round(config.roi.height)} px`
                    : "—"
                }
              />
              <MeasurementRow label={t("distributionBasis")} value={t("numberWeighted")} />
            </div>
          </details>
          <p className="scientific-note scientific-note--visible">{t("scientificNote")}</p>
        </>
      )}
    </aside>
  );
}
