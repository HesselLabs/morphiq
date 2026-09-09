import { useEffect, useMemo, useRef, useState } from "react";
import * as echarts from "echarts/core";
import { BarChart, LineChart, ScatterChart } from "echarts/charts";
import {
  AriaComponent,
  GridComponent,
  MarkLineComponent,
  TooltipComponent,
} from "echarts/components";
import { SVGRenderer } from "echarts/renderers";
import type { EChartsCoreOption, EChartsType } from "echarts/core";
import { cumulativeSeries, histogramBuckets } from "../../lib/chart-data";
import { formatValue } from "../../lib/units";
import type { Locale, StringKey } from "../../lib/i18n";
import type { ObjectMeasurement, Statistics } from "../../types/analysis";

echarts.use([
  BarChart,
  LineChart,
  ScatterChart,
  AriaComponent,
  GridComponent,
  MarkLineComponent,
  TooltipComponent,
  SVGRenderer,
]);

export type AnalysisChartView = "histogram" | "cumulative" | "morphology";

interface AnalysisChartProps {
  view: AnalysisChartView;
  measurements: ObjectMeasurement[];
  statistics: Statistics;
  bins: number | "auto";
  locale: Locale;
  t(key: StringKey): string;
  onSelectObject(object: ObjectMeasurement): void;
}

interface ChartColors {
  text: string;
  muted: string;
  grid: string;
  contour: string;
  selection: string;
  excluded: string;
  tooltipBg: string;
  tooltipBorder: string;
}

function useResolvedTheme(): "light" | "dark" {
  const read = () =>
    document.documentElement.dataset.theme === "dark" ? "dark" : "light";
  const [theme, setTheme] = useState<"light" | "dark">(read);
  useEffect(() => {
    const observer = new MutationObserver(() => setTheme(read()));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => observer.disconnect();
  }, []);
  return theme;
}

function chartColors(theme: "light" | "dark"): ChartColors {
  return theme === "dark"
    ? {
        text: "#edf1f3",
        muted: "#a9b2b8",
        grid: "#3b4349",
        contour: "#61d4e4",
        selection: "#e3a33a",
        excluded: "#d8574d",
        tooltipBg: "#252b30",
        tooltipBorder: "#4a555c",
      }
    : {
        text: "#172027",
        muted: "#59666e",
        grid: "#d1d7db",
        contour: "#1c9fb1",
        selection: "#b46f08",
        excluded: "#c64e45",
        tooltipBg: "#ffffff",
        tooltipBorder: "#b8c0c5",
      };
}

function percentileLines(
  statistics: Statistics,
  color: ChartColors,
  categoryIndex?: (value: number) => number,
) {
  const percentiles: ReadonlyArray<
    readonly ["D10" | "D50" | "D90", number | null]
  > = [
    ["D10", statistics.d10],
    ["D50", statistics.d50],
    ["D90", statistics.d90],
  ];
  return percentiles.flatMap(([name, value]) =>
    value === null
      ? []
      : [{
      name,
      xAxis: categoryIndex ? categoryIndex(value) : value,
      lineStyle: {
        color: name === "D50" ? color.selection : color.muted,
        type: name === "D50" ? "solid" : "dashed",
        width: name === "D50" ? 1.5 : 1,
      },
      label: {
        color: name === "D50" ? color.selection : color.muted,
        fontSize: 9,
        formatter: name,
      },
    }],
  );
}

function tooltipOption(colors: ChartColors) {
  return {
    trigger: "axis" as const,
    backgroundColor: colors.tooltipBg,
    borderColor: colors.tooltipBorder,
    borderWidth: 1,
    padding: [7, 9],
    textStyle: { color: colors.text, fontSize: 11 },
    extraCssText: "box-shadow: none; border-radius: 3px;",
  };
}

function baseOption(colors: ChartColors, description: string): EChartsCoreOption {
  return {
    animation: false,
    aria: { enabled: true, label: { description } },
    grid: { left: 42, right: 12, top: 22, bottom: 38, containLabel: false },
    textStyle: { color: colors.text, fontFamily: "inherit", fontSize: 11 },
    tooltip: tooltipOption(colors),
  };
}

function useChartOption({
  view,
  measurements,
  statistics,
  bins,
  locale,
  t,
}: Omit<AnalysisChartProps, "onSelectObject">): EChartsCoreOption {
  const theme = useResolvedTheme();
  return useMemo(() => {
    const colors = chartColors(theme);
    const included = measurements.filter((item) => !item.excluded);
    const includedDiameters = included.map((item) => item.equivalentDiameter);
    const axis = {
      axisLine: { lineStyle: { color: colors.grid } },
      axisTick: { show: false },
      axisLabel: { color: colors.muted, fontSize: 10, hideOverlap: true },
      splitLine: { lineStyle: { color: colors.grid, opacity: 0.58 } },
      nameTextStyle: { color: colors.muted, fontSize: 10 },
    };
    const unit = statistics.diameterUnit;

    if (view === "histogram") {
      const buckets = histogramBuckets(includedDiameters, bins);
      const labels = buckets.map((bucket) => formatValue(bucket.center, 2));
      const closestIndex = (value: number) => {
        let closest = 0;
        let distance = Number.POSITIVE_INFINITY;
        buckets.forEach((bucket, index) => {
          const next = Math.abs(bucket.center - value);
          if (next < distance) {
            closest = index;
            distance = next;
          }
        });
        return closest;
      };
      return {
        ...baseOption(colors, `${t("histogramAria")} (${unit})`),
        tooltip: {
          ...tooltipOption(colors),
          trigger: "item",
          formatter: (params: { dataIndex: number; value: number }) => {
            const bucket = buckets[params.dataIndex];
            if (!bucket) return "";
            return `${formatValue(bucket.start, 3)}–${formatValue(bucket.end, 3)} ${unit}<br/><strong>${params.value}</strong> ${t("objectCountSuffix")}`;
          },
        },
        xAxis: {
          ...axis,
          type: "category",
          data: labels,
          name: `${t("equivalentDiameter")} (${unit})`,
          nameLocation: "middle",
          nameGap: 26,
          axisLabel: { ...axis.axisLabel, interval: Math.max(0, Math.ceil(labels.length / 5) - 1) },
        },
        yAxis: {
          ...axis,
          type: "value",
          name: t("count"),
          nameGap: 9,
          minInterval: 1,
        },
        series: [
          {
            type: "bar",
            data: buckets.map((bucket) => bucket.count),
            itemStyle: { color: colors.contour },
            barMaxWidth: 28,
            markLine: {
              symbol: "none",
              silent: true,
              data: percentileLines(statistics, colors, closestIndex),
            },
          },
        ],
      };
    }

    if (view === "cumulative") {
      return {
        ...baseOption(colors, t("cumulativeChartAria")),
        xAxis: {
          ...axis,
          type: "value",
          name: `${t("equivalentDiameter")} (${unit})`,
          nameLocation: "middle",
          nameGap: 26,
          scale: true,
        },
        yAxis: {
          ...axis,
          type: "value",
          name: t("cumulativePercent"),
          min: 0,
          max: 100,
          interval: 25,
          axisLabel: { ...axis.axisLabel, formatter: "{value}%" },
        },
        series: [
          {
            type: "line",
            data: cumulativeSeries(includedDiameters),
            showSymbol: false,
            lineStyle: { color: colors.contour, width: 2 },
            areaStyle: { color: colors.contour, opacity: 0.08 },
            markLine: {
              symbol: "none",
              silent: true,
              data: percentileLines(statistics, colors),
            },
          },
        ],
      };
    }

    const toPoint = (item: ObjectMeasurement) => ({
      value: [
        item.equivalentDiameter,
        item.circularity,
        item.aspectRatio,
        item.id,
        item.centroidX,
        item.centroidY,
      ],
    });
    return {
      ...baseOption(colors, t("morphologyChartAria")),
      tooltip: {
        ...tooltipOption(colors),
        trigger: "item",
        formatter: (params: { value: number[]; seriesName: string }) => {
          const [diameter, circularity, aspectRatio, id] = params.value;
          return `<strong>${t("object")} #${id}</strong><br/>${t("equivalentDiameter")}: ${formatValue(diameter)} ${unit}<br/>${t("circularity")}: ${formatValue(circularity)}<br/>${t("aspectRatio")}: ${formatValue(aspectRatio)}<br/>${params.seriesName}`;
        },
      },
      xAxis: {
        ...axis,
        type: "value",
        name: `${t("equivalentDiameter")} (${unit})`,
        nameLocation: "middle",
        nameGap: 26,
        scale: true,
      },
      yAxis: {
        ...axis,
        type: "value",
        name: t("circularity"),
        min: 0,
        max: 1,
        interval: 0.25,
      },
      series: [
        {
          name: t("included"),
          type: "scatter",
          data: included.map(toPoint),
          symbolSize: 7,
          itemStyle: { color: colors.contour, opacity: 0.78 },
          emphasis: { scale: 1.45, itemStyle: { color: colors.selection, opacity: 1 } },
        },
        {
          name: t("excluded"),
          type: "scatter",
          data: measurements.filter((item) => item.excluded).map(toPoint),
          symbolSize: 7,
          itemStyle: { color: colors.excluded, opacity: 0.72 },
          emphasis: { scale: 1.45, itemStyle: { opacity: 1 } },
        },
      ],
    };
  }, [bins, locale, measurements, statistics, t, theme, view]);
}

export function AnalysisChart(props: AnalysisChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<EChartsType | null>(null);
  const selectRef = useRef(props.onSelectObject);
  const measurementsRef = useRef(props.measurements);
  selectRef.current = props.onSelectObject;
  measurementsRef.current = props.measurements;
  const option = useChartOption(props);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const chart = echarts.init(container, undefined, { renderer: "svg" });
    chartRef.current = chart;
    const handleClick = (params: { value?: unknown }) => {
      if (!Array.isArray(params.value) || typeof params.value[3] !== "number") return;
      const objectId = params.value[3];
      const object = measurementsRef.current.find((item) => item.id === objectId);
      if (object) selectRef.current(object);
    };
    chart.on("click", handleClick);
    const resizeObserver = new ResizeObserver(() => chart.resize());
    resizeObserver.observe(container);
    return () => {
      resizeObserver.disconnect();
      chart.dispose();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    chartRef.current?.setOption(option, { notMerge: true, lazyUpdate: true });
  }, [option]);

  return (
    <div
      ref={containerRef}
      className="analysis-chart"
      role="img"
      aria-label={
        props.view === "histogram"
          ? props.t("histogramAria")
          : props.view === "cumulative"
            ? props.t("cumulativeChartAria")
            : props.t("morphologyChartAria")
      }
    />
  );
}
