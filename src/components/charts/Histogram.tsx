import { useMemo } from "react";
import { buildHistogram } from "../../lib/histogram";
import { useI18n } from "../../lib/i18n";
import { formatValue } from "../../lib/units";

interface HistogramProps {
  values: number[];
  unit: string;
  bins: number | "auto";
}

export function Histogram({ values, unit, bins }: HistogramProps) {
  const { t } = useI18n();
  const data = useMemo(() => {
    return buildHistogram(values, bins);
  }, [values, bins]);

  if (!data) {
    return <div className="histogram-empty">{t("noIncludedObjects")}</div>;
  }

  const plot = { x: 34, y: 10, width: 214, height: 120 };
  const barWidth = plot.width / data.buckets.length;
  return (
    <svg
      className="histogram"
      viewBox="0 0 260 172"
      role="img"
      aria-label={`${t("histogramAria")} (${unit})`}
    >
      <line x1={plot.x} y1={plot.y} x2={plot.x} y2={plot.y + plot.height} />
      <line
        x1={plot.x}
        y1={plot.y + plot.height}
        x2={plot.x + plot.width}
        y2={plot.y + plot.height}
      />
      {[0, 0.5, 1].map((fraction) => {
        const y = plot.y + plot.height * (1 - fraction);
        return (
          <g key={fraction}>
            <line className="grid-line" x1={plot.x} y1={y} x2={plot.x + plot.width} y2={y} />
            <text x={plot.x - 6} y={y + 3} textAnchor="end">
              {Math.round(data.highest * fraction)}
            </text>
          </g>
        );
      })}
      {data.buckets.map((value, index) => {
        const height = (value / data.highest) * plot.height;
        return (
          <rect
            key={index}
            x={plot.x + index * barWidth + 0.7}
            y={plot.y + plot.height - height}
            width={Math.max(1, barWidth - 1.4)}
            height={height}
          />
        );
      })}
      <text x={plot.x} y={plot.y + plot.height + 14} textAnchor="middle">
        {formatValue(data.min, 2)}
      </text>
      <text
        x={plot.x + plot.width}
        y={plot.y + plot.height + 14}
        textAnchor="middle"
      >
        {formatValue(data.max, 2)}
      </text>
      <text className="axis-title" x={plot.x + plot.width / 2} y="168" textAnchor="middle">
        {t("equivalentDiameter")} ({unit})
      </text>
      <text
        className="axis-title"
        x="9"
        y={plot.y + plot.height / 2}
        textAnchor="middle"
        transform={`rotate(-90 9 ${plot.y + plot.height / 2})`}
      >
        {t("count")}
      </text>
    </svg>
  );
}
