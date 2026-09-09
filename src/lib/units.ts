import type { CalibrationLine, LengthUnit } from "../types/analysis";

const METERS_PER_UNIT: Record<Exclude<LengthUnit, "px">, number> = {
  nm: 1e-9,
  um: 1e-6,
  mm: 1e-3,
};

export function unitSymbol(unit: LengthUnit): string {
  return unit === "um" ? "µm" : unit;
}

export function toMeters(value: number, unit: Exclude<LengthUnit, "px">): number {
  return value * METERS_PER_UNIT[unit];
}

export function scaleFromLine(
  line: CalibrationLine,
  actualLength: number,
  unit: Exclude<LengthUnit, "px">,
): number | null {
  const pixels = lineLength(line);
  if (!Number.isFinite(actualLength) || actualLength <= 0 || pixels <= 0) {
    return null;
  }
  return toMeters(actualLength, unit) / pixels;
}

export function lineLength(line: CalibrationLine): number {
  return Math.hypot(line.end.x - line.start.x, line.end.y - line.start.y);
}

export function bestScaleDisplay(metersPerPixel: number): {
  value: number;
  unit: Exclude<LengthUnit, "px">;
} {
  if (metersPerPixel < 1e-6) {
    return { value: metersPerPixel / 1e-9, unit: "nm" };
  }
  if (metersPerPixel < 1e-3) {
    return { value: metersPerPixel / 1e-6, unit: "um" };
  }
  return { value: metersPerPixel / 1e-3, unit: "mm" };
}

export function formatValue(value: number | null, digits = 3): string {
  if (value === null || !Number.isFinite(value)) return "—";
  if (value === 0) return "0";
  if (Math.abs(value) >= 1_000_000 || Math.abs(value) < 0.001) {
    return value.toExponential(2);
  }
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: digits,
    minimumFractionDigits: 0,
  }).format(value);
}
