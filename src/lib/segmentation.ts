import type { ObjectMeasurement } from "../types/analysis";

export function isHighlyFragmented(
  measurements: ObjectMeasurement[],
  analyzedPixels: number,
): boolean {
  const included = measurements.filter((measurement) => !measurement.excluded);
  if (included.length <= 500) return false;

  const tinyRegionRatio =
    included.filter((measurement) => measurement.pixelArea <= 7).length /
    included.length;
  const objectsPerMegapixel =
    included.length / Math.max(analyzedPixels / 1e6, 1);
  return objectsPerMegapixel > 500 && tinyRegionRatio > 0.6;
}

export function isVerySparseResult(
  objects: number,
  areaFractionPercent: number,
): boolean {
  return objects > 0 && objects < 100 && areaFractionPercent < 0.25;
}
