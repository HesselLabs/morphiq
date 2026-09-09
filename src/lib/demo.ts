import type {
  AnalysisConfig,
  AnalysisResult,
  ObjectMeasurement,
  OpenImageResponse,
} from "../types/analysis";

function random(seed: number) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 0xffffffff;
  };
}

export function createVisualQaFixture(): {
  opened: OpenImageResponse;
  result: AnalysisResult;
} {
  const width = 1200;
  const height = 780;
  const scanHeight = 730;
  const rng = random(4821);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d")!;
  const image = context.createImageData(width, height);
  for (let y = 0; y < scanHeight; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const relief = 18 * Math.sin(x / 94) + 12 * Math.cos(y / 61) + (rng() - 0.5) * 34;
      const value = Math.max(72, Math.min(205, 143 + relief));
      const index = (y * width + x) * 4;
      image.data[index] = value;
      image.data[index + 1] = value;
      image.data[index + 2] = value;
      image.data[index + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  context.fillStyle = "#111";
  context.fillRect(0, scanHeight, width, height - scanHeight);
  context.strokeStyle = "#eee";
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(width - 180, height - 24);
  context.lineTo(width - 70, height - 24);
  context.stroke();
  context.fillStyle = "#eee";
  context.font = "13px Segoe UI";
  context.fillText("5 µm", width - 140, height - 31);

  const objects: ObjectMeasurement[] = [];
  const poreGeometry: Array<{ x: number; y: number; rx: number; ry: number }> = [];
  for (let id = 1; id <= 96; id += 1) {
    const x = 30 + rng() * (width - 60);
    const y = 24 + rng() * (scanHeight - 48);
    const rx = 4 + Math.pow(rng(), 1.7) * 24;
    const ry = rx * (0.65 + rng() * 0.7);
    poreGeometry.push({ x, y, rx, ry });
    context.save();
    context.translate(x, y);
    context.rotate((rng() - 0.5) * 1.6);
    const gradient = context.createRadialGradient(-rx * 0.25, -ry * 0.25, 1, 0, 0, rx);
    gradient.addColorStop(0, "#202426");
    gradient.addColorStop(0.7, "#3a3f41");
    gradient.addColorStop(1, "#73797b");
    context.fillStyle = gradient;
    context.beginPath();
    context.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    context.fill();
    context.restore();
    const areaPx = Math.PI * rx * ry;
    const diameter = 2 * Math.sqrt(areaPx / Math.PI) * 0.00827;
    objects.push({
      id,
      pixelArea: Math.round(areaPx),
      area: areaPx * 0.00827 ** 2,
      areaUnit: "µm²",
      equivalentDiameter: diameter,
      diameterUnit: "µm",
      perimeter: Math.PI * (3 * (rx + ry) - Math.sqrt((3 * rx + ry) * (rx + 3 * ry))) * 0.00827,
      circularity: Math.min(rx, ry) / Math.max(rx, ry),
      bbox: { x: x - rx, y: y - ry, width: rx * 2, height: ry * 2 },
      bboxWidth: rx * 2 * 0.00827,
      bboxHeight: ry * 2 * 0.00827,
      aspectRatio: Math.max(rx, ry) / Math.min(rx, ry),
      centroidX: x,
      centroidY: y,
      touchesBorder: false,
      excluded: id === 8 || id === 33,
      exclusionReason: id === 8 || id === 33 ? "manual" : null,
    });
  }
  const originalDataUrl = canvas.toDataURL("image/png");

  const overlayCanvas = document.createElement("canvas");
  overlayCanvas.width = width;
  overlayCanvas.height = height;
  const overlay = overlayCanvas.getContext("2d")!;
  overlay.drawImage(canvas, 0, 0);
  overlay.lineWidth = 1.4;
  for (const [index, pore] of poreGeometry.entries()) {
    const excluded = objects[index].excluded;
    overlay.strokeStyle = excluded ? "#d8574d" : "#61d4e4";
    overlay.fillStyle = excluded ? "rgba(216,87,77,.05)" : "rgba(97,212,228,.08)";
    overlay.beginPath();
    overlay.ellipse(pore.x, pore.y, pore.rx, pore.ry, 0, 0, Math.PI * 2);
    overlay.fill();
    overlay.stroke();
  }
  const maskCanvas = document.createElement("canvas");
  maskCanvas.width = width;
  maskCanvas.height = height;
  const mask = maskCanvas.getContext("2d")!;
  mask.fillStyle = "black";
  mask.fillRect(0, 0, width, height);
  mask.fillStyle = "white";
  for (const pore of poreGeometry) {
    mask.beginPath();
    mask.ellipse(pore.x, pore.y, pore.rx, pore.ry, 0, 0, Math.PI * 2);
    mask.fill();
  }

  const config: AnalysisConfig = {
    targetType: "pore",
    customTargetLabel: "Target",
    foregroundMode: "dark",
    thresholdMethod: "otsu",
    thresholdValue: 0.42,
    adaptiveSensitivity: 0.5,
    smoothing: 1,
    backgroundCorrection: "light",
    opening: 1,
    closing: 1,
    minDiameter: 0.05,
    maxDiameter: null,
    minCircularity: null,
    maxAspectRatio: null,
    excludeBorder: true,
    roi: { x: 0, y: 0, width, height: scanHeight },
    calibration: {
      metersPerPixel: 8.27e-9,
      displayUnit: "um",
      confirmed: true,
      source: "FEI Scan.PixelWidth",
    },
  };
  const included = objects.filter((item) => !item.excluded);
  const sorted = included.map((item) => item.equivalentDiameter).sort((a, b) => a - b);
  const percentile = (p: number) => sorted[Math.round((sorted.length - 1) * p)];
  const mean = sorted.reduce((sum, value) => sum + value, 0) / sorted.length;
  const result: AnalysisResult = {
    config,
    appliedThreshold: 0.42,
    maskDataUrl: maskCanvas.toDataURL("image/png"),
    overlayDataUrl: overlayCanvas.toDataURL("image/png"),
    measurements: objects,
    statistics: {
      objects: included.length,
      mean,
      median: percentile(0.5),
      stdDev: Math.sqrt(sorted.reduce((sum, value) => sum + (value - mean) ** 2, 0) / sorted.length),
      d10: percentile(0.1),
      d50: percentile(0.5),
      d90: percentile(0.9),
      areaFractionPercent: 8.4,
      diameterUnit: "µm",
      distributionBasis: "number",
    },
    processingMs: 184,
  };
  const opened: OpenImageResponse = {
    sessionId: "demo-visual-qa",
    image: {
      filename: "sample_porous_sem.tif",
      path: "visual-qa-only",
      width,
      height,
      bitDepth: 8,
      channels: 3,
      colorModel: "Rgb8",
      previewWidth: width,
      previewHeight: height,
      suggestedRoi: config.roi,
      metadataCalibration: {
        metersPerPixel: 8.27e-9,
        displayValue: 8.27,
        displayUnit: "nm",
        source: "FEI Scan.PixelWidth",
        requiresConfirmation: true,
      },
    },
    previewDataUrl: originalDataUrl,
    config,
  };
  return { opened, result };
}
