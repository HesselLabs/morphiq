import {
  Hash,
  Hand,
  Maximize,
  ScanLine,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { open } from "@tauri-apps/plugin-dialog";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent,
} from "react";
import { useI18n } from "../../lib/i18n";
import { formatValue, lineLength } from "../../lib/units";
import { useAnalysisStore } from "../../stores/analysis-store";
import type { CalibrationLine, Point, Roi } from "../../types/analysis";

type DragState =
  | { kind: "pan"; start: Point; origin: Point; moved: boolean }
  | { kind: "roi" | "calibration"; start: Point };

export function ImageViewer() {
  const { t } = useI18n();
  const {
    state,
    openPath,
    patchConfig,
    setInteractionMode,
    setCalibrationLine,
    selectAt,
    setZoomPercent,
    fitImage,
  } = useAnalysisStore();
  const stageRef = useRef<HTMLDivElement>(null);
  const stackRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<Point>({ x: 0, y: 0 });
  const [drag, setDrag] = useState<DragState | null>(null);
  const [roiDraft, setRoiDraft] = useState<Roi | null>(null);
  const [lineDraft, setLineDraft] = useState<CalibrationLine | null>(null);
  const [showIds, setShowIds] = useState(false);
  const opened = state.opened;
  const result = state.result;

  const imageSource = useMemo(() => {
    if (!opened) return "";
    if (state.viewerMode === "mask") return result?.maskDataUrl ?? opened.previewDataUrl;
    if (state.viewerMode === "overlay")
      return result?.overlayDataUrl ?? opened.previewDataUrl;
    return opened.previewDataUrl;
  }, [opened, result, state.viewerMode]);

  const fit = useCallback(() => {
    if (!opened || !stageRef.current) return;
    const bounds = stageRef.current.getBoundingClientRect();
    const fitted = Math.min(
      Math.max(0.04, (bounds.width - 40) / opened.image.previewWidth),
      Math.max(0.04, (bounds.height - 40) / opened.image.previewHeight),
    );
    setZoom(fitted);
    setPan({ x: 0, y: 0 });
  }, [opened]);

  useEffect(() => fit(), [opened?.sessionId, fit, state.fitSignal]);

  useEffect(() => {
    if (!opened || state.actualSignal === 0) return;
    setZoom(opened.image.width / opened.image.previewWidth);
    setPan({ x: 0, y: 0 });
  }, [state.actualSignal, opened]);

  useEffect(() => {
    if (!opened || !state.config?.roi || !stageRef.current) return;
    const roi = state.config.roi;
    const bounds = stageRef.current.getBoundingClientRect();
    const previewScaleX = opened.image.previewWidth / opened.image.width;
    const previewScaleY = opened.image.previewHeight / opened.image.height;
    const roiWidth = roi.width * previewScaleX;
    const roiHeight = roi.height * previewScaleY;
    const fitted = Math.min(
      (bounds.width - 44) / roiWidth,
      (bounds.height - 44) / roiHeight,
    );
    const roiCenterX = (roi.x + roi.width / 2) * previewScaleX;
    const roiCenterY = (roi.y + roi.height / 2) * previewScaleY;
    setZoom(fitted);
    setPan({
      x: -(roiCenterX - opened.image.previewWidth / 2) * fitted,
      y: -(roiCenterY - opened.image.previewHeight / 2) * fitted,
    });
  }, [state.focusRoiSignal]);

  useEffect(() => {
    if (!opened) return;
    const originalPixelsPerPreviewPixel = opened.image.width / opened.image.previewWidth;
    setZoomPercent((zoom / originalPixelsPerPreviewPixel) * 100);
  }, [zoom, opened, setZoomPercent]);

  useEffect(() => {
    if (!stageRef.current) return;
    const observer = new ResizeObserver(() => {
      if (!opened) return;
      fit();
    });
    observer.observe(stageRef.current);
    return () => observer.disconnect();
  }, [opened?.sessionId, fit]);

  const imagePoint = (clientX: number, clientY: number): Point | null => {
    if (!opened || !stackRef.current) return null;
    const rect = stackRef.current.getBoundingClientRect();
    return {
      x: Math.max(
        0,
        Math.min(opened.image.width - 1, ((clientX - rect.left) / rect.width) * opened.image.width),
      ),
      y: Math.max(
        0,
        Math.min(
          opened.image.height - 1,
          ((clientY - rect.top) / rect.height) * opened.image.height,
        ),
      ),
    };
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!opened || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    if (state.interactionMode === "pan") {
      setDrag({
        kind: "pan",
        start: { x: event.clientX, y: event.clientY },
        origin: pan,
        moved: false,
      });
      return;
    }
    const point = imagePoint(event.clientX, event.clientY);
    if (!point) return;
    if (state.interactionMode === "roi") {
      setDrag({ kind: "roi", start: point });
      setRoiDraft({ x: point.x, y: point.y, width: 1, height: 1 });
    } else {
      setDrag({ kind: "calibration", start: point });
      setLineDraft({ start: point, end: point });
    }
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    if (drag.kind === "pan") {
      const dx = event.clientX - drag.start.x;
      const dy = event.clientY - drag.start.y;
      setPan({ x: drag.origin.x + dx, y: drag.origin.y + dy });
      if (!drag.moved && Math.hypot(dx, dy) > 3) setDrag({ ...drag, moved: true });
      return;
    }
    const point = imagePoint(event.clientX, event.clientY);
    if (!point) return;
    if (drag.kind === "roi") {
      setRoiDraft({
        x: Math.min(drag.start.x, point.x),
        y: Math.min(drag.start.y, point.y),
        width: Math.max(1, Math.abs(point.x - drag.start.x)),
        height: Math.max(1, Math.abs(point.y - drag.start.y)),
      });
    } else {
      setLineDraft({ start: drag.start, end: point });
    }
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    if (drag.kind === "pan" && !drag.moved && state.viewerMode === "overlay") {
      const point = imagePoint(event.clientX, event.clientY);
      if (point) void selectAt(point.x, point.y);
    } else if (drag.kind === "roi" && roiDraft) {
      const rounded = {
        x: Math.round(roiDraft.x),
        y: Math.round(roiDraft.y),
        width: Math.round(roiDraft.width),
        height: Math.round(roiDraft.height),
      };
      if (rounded.width >= 2 && rounded.height >= 2) patchConfig({ roi: rounded });
      setRoiDraft(null);
      setInteractionMode("pan");
    } else if (drag.kind === "calibration" && lineDraft) {
      if (lineLength(lineDraft) >= 2) setCalibrationLine(lineDraft);
      setLineDraft(null);
    }
    setDrag(null);
  };

  const onWheel = (event: WheelEvent<HTMLDivElement>) => {
    if (!opened) return;
    event.preventDefault();
    const factor = Math.exp(-event.deltaY * 0.0015);
    setZoom((value) => Math.min(24, Math.max(0.03, value * factor)));
  };

  if (!opened) {
    return (
      <main className="image-stage image-stage--empty">
        <div className="empty-state">
          <div className="empty-state__icon"><ScanLine size={28} /></div>
          <h1>{t("dropImage")}</h1>
          <span>{t("or")}</span>
          <button
            className="primary-button"
            onClick={async () => {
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
            }}
          >
            {t("openImage")}
          </button>
          <p>{t("supported")}</p>
        </div>
      </main>
    );
  }

  const displayedLine = lineDraft ?? state.calibrationLine;
  const displayedRoi = roiDraft ?? state.config?.roi;
  const cursor =
    state.interactionMode === "pan"
      ? drag?.kind === "pan"
        ? "grabbing"
        : "grab"
      : "crosshair";

  return (
    <main
      ref={stageRef}
      className="image-stage"
      style={{ cursor }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => setDrag(null)}
      onWheel={onWheel}
    >
      <div
        ref={stackRef}
        className="image-stack"
        style={{
          width: opened.image.previewWidth,
          height: opened.image.previewHeight,
          left: `calc(50% - ${opened.image.previewWidth / 2}px + ${pan.x}px)`,
          top: `calc(50% - ${opened.image.previewHeight / 2}px + ${pan.y}px)`,
          transform: `scale(${zoom})`,
        }}
      >
        <img
          src={imageSource}
          alt={`${opened.image.filename} · ${t(state.viewerMode)}`}
          draggable={false}
        />
        <svg
          className="interaction-overlay"
          viewBox={`0 0 ${opened.image.width} ${opened.image.height}`}
          aria-hidden="true"
        >
          {displayedRoi && (
            <rect
              className="roi-outline"
              x={displayedRoi.x}
              y={displayedRoi.y}
              width={displayedRoi.width}
              height={displayedRoi.height}
            />
          )}
          {displayedLine && (
            <g className="calibration-line">
              <line
                x1={displayedLine.start.x}
                y1={displayedLine.start.y}
                x2={displayedLine.end.x}
                y2={displayedLine.end.y}
              />
              <circle cx={displayedLine.start.x} cy={displayedLine.start.y} r="5" />
              <circle cx={displayedLine.end.x} cy={displayedLine.end.y} r="5" />
              <text
                x={(displayedLine.start.x + displayedLine.end.x) / 2}
                y={(displayedLine.start.y + displayedLine.end.y) / 2 - 10}
                textAnchor="middle"
              >
                {formatValue(lineLength(displayedLine), 1)} px
              </text>
            </g>
          )}
          {showIds &&
            result?.measurements.slice(0, 400).map((item) => (
              <text
                key={item.id}
                className={item.excluded ? "object-id is-excluded" : "object-id"}
                x={item.centroidX}
                y={item.centroidY}
              >
                #{item.id}
              </text>
            ))}
          {state.selectedObject && (
            <text
              className="selected-object-id"
              x={state.selectedObject.centroidX + 8}
              y={state.selectedObject.centroidY - 8}
            >
              #{state.selectedObject.id}
            </text>
          )}
        </svg>
      </div>
      <div className="canvas-tools" onPointerDown={(event) => event.stopPropagation()}>
        <button
          className={state.interactionMode === "pan" ? "is-selected" : ""}
          onClick={() => setInteractionMode("pan")}
          title={t("pan")}
        >
          <Hand size={16} />
        </button>
        <button onClick={() => setZoom((value) => Math.min(24, value * 1.2))} title={t("zoomIn")}>
          <ZoomIn size={16} />
        </button>
        <button onClick={() => setZoom((value) => Math.max(0.03, value / 1.2))} title={t("zoomOut")}>
          <ZoomOut size={16} />
        </button>
        <button onClick={fitImage} title={t("fitImage")}>
          <Maximize size={16} />
        </button>
        <button
          className={showIds ? "is-selected" : ""}
          onClick={() => setShowIds((value) => !value)}
          title={t("showIds")}
        >
          <Hash size={16} />
        </button>
      </div>
      {state.processingState === "processing" && (
        <div className="processing-indicator">{t("processing")}</div>
      )}
    </main>
  );
}
