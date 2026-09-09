import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  type PropsWithChildren,
} from "react";
import { api } from "../lib/tauri";
import { patchAnalysisConfig } from "../lib/config";
import type {
  AnalysisConfig,
  AnalysisResult,
  CalibrationLine,
  InteractionMode,
  ObjectMeasurement,
  OpenImageResponse,
  ThemeMode,
  ViewerMode,
} from "../types/analysis";

type ProcessingState = "idle" | "loading" | "processing" | "ready" | "error";

interface AnalysisState {
  opened: OpenImageResponse | null;
  config: AnalysisConfig | null;
  result: AnalysisResult | null;
  selectedObject: ObjectMeasurement | null;
  viewerMode: ViewerMode;
  interactionMode: InteractionMode;
  calibrationLine: CalibrationLine | null;
  processingState: ProcessingState;
  error: string | null;
  notice: string | null;
  revision: number;
  focusRoiSignal: number;
  fitSignal: number;
  actualSignal: number;
  zoomPercent: number;
  theme: ThemeMode;
}

type Action =
  | { type: "loading" }
  | { type: "opened"; payload: OpenImageResponse }
  | { type: "processing" }
  | { type: "result"; payload: AnalysisResult }
  | { type: "error"; payload: string }
  | { type: "patchConfig"; payload: Partial<AnalysisConfig> }
  | { type: "select"; payload: ObjectMeasurement | null; overlay?: string }
  | { type: "viewerMode"; payload: ViewerMode }
  | { type: "interactionMode"; payload: InteractionMode }
  | { type: "calibrationLine"; payload: CalibrationLine | null }
  | { type: "notice"; payload: string | null }
  | { type: "focusRoi" }
  | { type: "fit" }
  | { type: "actual" }
  | { type: "zoom"; payload: number }
  | { type: "theme"; payload: ThemeMode };

const initialState: AnalysisState = {
  opened: null,
  config: null,
  result: null,
  selectedObject: null,
  viewerMode: "overlay",
  interactionMode: "pan",
  calibrationLine: null,
  processingState: "idle",
  error: null,
  notice: null,
  revision: 0,
  focusRoiSignal: 0,
  fitSignal: 0,
  actualSignal: 0,
  zoomPercent: 100,
  theme: "system",
};

function reducer(state: AnalysisState, action: Action): AnalysisState {
  switch (action.type) {
    case "loading":
      return { ...state, processingState: "loading", error: null, notice: null };
    case "opened":
      return {
        ...state,
        opened: action.payload,
        config: action.payload.config,
        result: null,
        selectedObject: null,
        viewerMode: "overlay",
        interactionMode: "pan",
        calibrationLine: null,
        processingState: "processing",
        error: null,
        revision: state.revision + 1,
        focusRoiSignal: state.focusRoiSignal + 1,
      };
    case "processing":
      return { ...state, processingState: "processing", error: null };
    case "result": {
      const selected = state.selectedObject
        ? action.payload.measurements.find(
            (item) => item.id === state.selectedObject?.id,
          ) ?? null
        : null;
      return {
        ...state,
        config: action.payload.config,
        result: action.payload,
        selectedObject: selected,
        processingState: "ready",
        error: null,
      };
    }
    case "error":
      return { ...state, processingState: "error", error: action.payload };
    case "patchConfig":
      if (!state.config) return state;
      return {
        ...state,
        config: patchAnalysisConfig(state.config, action.payload),
        revision: state.revision + 1,
      };
    case "select":
      return {
        ...state,
        selectedObject: action.payload,
        result:
          action.overlay && state.result
            ? { ...state.result, overlayDataUrl: action.overlay }
            : state.result,
      };
    case "viewerMode":
      return { ...state, viewerMode: action.payload };
    case "interactionMode":
      return { ...state, interactionMode: action.payload };
    case "calibrationLine":
      return { ...state, calibrationLine: action.payload };
    case "notice":
      return { ...state, notice: action.payload };
    case "focusRoi":
      return { ...state, focusRoiSignal: state.focusRoiSignal + 1 };
    case "fit":
      return { ...state, fitSignal: state.fitSignal + 1 };
    case "actual":
      return { ...state, actualSignal: state.actualSignal + 1 };
    case "zoom":
      return { ...state, zoomPercent: action.payload };
    case "theme":
      return { ...state, theme: action.payload };
  }
}

function errorMessage(error: unknown): string {
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message;
  return "The operation could not be completed.";
}

function withDemoExclusion(
  result: AnalysisResult,
  objectId: number | null,
  excluded: boolean,
): AnalysisResult {
  const measurements: ObjectMeasurement[] = result.measurements.map((item) =>
    objectId === null || item.id === objectId
      ? {
          ...item,
          excluded: objectId === null ? false : excluded,
          exclusionReason: objectId === null ? null : excluded ? "manual" : null,
        }
      : item,
  );
  const included = measurements.filter((item) => !item.excluded);
  const values = included.map((item) => item.equivalentDiameter).sort((a, b) => a - b);
  const mean = values.length
    ? values.reduce((sum, value) => sum + value, 0) / values.length
    : null;
  const percentile = (p: number) =>
    values.length ? values[Math.round((values.length - 1) * p)] : null;
  const roi = result.config.roi;
  const areaPixels = roi ? roi.width * roi.height : 1;
  return {
    ...result,
    measurements,
    statistics: {
      ...result.statistics,
      objects: included.length,
      mean,
      median: percentile(0.5),
      stdDev:
        mean === null
          ? null
          : Math.sqrt(
              values.reduce((sum, value) => sum + (value - mean) ** 2, 0) /
                values.length,
            ),
      d10: percentile(0.1),
      d50: percentile(0.5),
      d90: percentile(0.9),
      areaFractionPercent:
        (included.reduce((sum, item) => sum + item.pixelArea, 0) / areaPixels) * 100,
    },
  };
}

interface AnalysisStore {
  state: AnalysisState;
  openPath(path: string): Promise<void>;
  openSessionPath(path: string): Promise<void>;
  patchConfig(patch: Partial<AnalysisConfig>): void;
  setViewerMode(mode: ViewerMode): void;
  setInteractionMode(mode: InteractionMode): void;
  setCalibrationLine(line: CalibrationLine | null): void;
  selectAt(x: number, y: number): Promise<void>;
  setObjectExcluded(objectId: number, excluded: boolean): Promise<void>;
  restoreObjects(): Promise<void>;
  setNotice(message: string | null): void;
  focusRoi(): void;
  fitImage(): void;
  actualSize(): void;
  setZoomPercent(value: number): void;
  setTheme(theme: ThemeMode): void;
  loadFixture(opened: OpenImageResponse, result: AnalysisResult): void;
}

const StoreContext = createContext<AnalysisStore | null>(null);

export function AnalysisStoreProvider({ children }: PropsWithChildren) {
  const [state, dispatch] = useReducer(reducer, initialState);
  const requestSequence = useRef(0);

  const openPath = useCallback(async (path: string) => {
    dispatch({ type: "loading" });
    try {
      dispatch({ type: "opened", payload: await api.openImage(path) });
    } catch (error) {
      dispatch({ type: "error", payload: errorMessage(error) });
    }
  }, []);

  const openSessionPath = useCallback(async (path: string) => {
    dispatch({ type: "loading" });
    try {
      const response = await api.openSession(path);
      dispatch({ type: "opened", payload: response.opened });
      dispatch({ type: "result", payload: response.analysis });
    } catch (error) {
      dispatch({ type: "error", payload: errorMessage(error) });
    }
  }, []);

  useEffect(() => {
    if (!state.opened || !state.config) return;
    if (state.opened.sessionId.startsWith("demo-")) return;
    const requestId = ++requestSequence.current;
    const timeout = window.setTimeout(async () => {
      dispatch({ type: "processing" });
      try {
        const result = await api.updateAnalysis(
          state.opened!.sessionId,
          state.config!,
        );
        if (requestSequence.current === requestId) {
          dispatch({ type: "result", payload: result });
        }
      } catch (error) {
        if (requestSequence.current === requestId) {
          dispatch({ type: "error", payload: errorMessage(error) });
        }
      }
    }, state.config.thresholdMethod === "otsu" ? 80 : 160);
    return () => window.clearTimeout(timeout);
  }, [state.opened, state.revision]);

  useEffect(() => {
    const root = document.documentElement;
    const preferredDark = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const resolved =
        state.theme === "system"
          ? preferredDark.matches
            ? "dark"
            : "light"
          : state.theme;
      root.dataset.theme = resolved;
    };
    apply();
    preferredDark.addEventListener("change", apply);
    return () => preferredDark.removeEventListener("change", apply);
  }, [state.theme]);

  const patchConfig = useCallback((patch: Partial<AnalysisConfig>) => {
    dispatch({ type: "patchConfig", payload: patch });
  }, []);
  const setViewerMode = useCallback(
    (payload: ViewerMode) => dispatch({ type: "viewerMode", payload }),
    [],
  );
  const setInteractionMode = useCallback(
    (payload: InteractionMode) =>
      dispatch({ type: "interactionMode", payload }),
    [],
  );
  const setCalibrationLine = useCallback(
    (payload: CalibrationLine | null) =>
      dispatch({ type: "calibrationLine", payload }),
    [],
  );

  const selectAt = useCallback(
    async (x: number, y: number) => {
      if (!state.opened || !state.result) return;
      if (state.opened.sessionId.startsWith("demo-")) {
        const measurement =
          state.result.measurements.find(
            (item) =>
              x >= item.bbox.x &&
              y >= item.bbox.y &&
              x <= item.bbox.x + item.bbox.width &&
              y <= item.bbox.y + item.bbox.height,
          ) ?? null;
        dispatch({ type: "select", payload: measurement });
        return;
      }
      try {
        const selected = await api.selectObject(state.opened.sessionId, x, y);
        dispatch({
          type: "select",
          payload: selected.measurement,
          overlay: selected.overlayDataUrl,
        });
      } catch (error) {
        dispatch({ type: "error", payload: errorMessage(error) });
      }
    },
    [state.opened, state.result],
  );

  const setObjectExcluded = useCallback(
    async (objectId: number, excluded: boolean) => {
      if (!state.opened) return;
      if (state.opened.sessionId.startsWith("demo-") && state.result) {
        dispatch({
          type: "result",
          payload: withDemoExclusion(state.result, objectId, excluded),
        });
        return;
      }
      dispatch({ type: "processing" });
      try {
        const result = await api.excludeObject(
          state.opened.sessionId,
          objectId,
          excluded,
        );
        dispatch({ type: "result", payload: result });
      } catch (error) {
        dispatch({ type: "error", payload: errorMessage(error) });
      }
    },
    [state.opened, state.result],
  );

  const restoreObjects = useCallback(async () => {
    if (!state.opened) return;
    if (state.opened.sessionId.startsWith("demo-") && state.result) {
      dispatch({ type: "result", payload: withDemoExclusion(state.result, null, false) });
      dispatch({ type: "select", payload: null });
      return;
    }
    dispatch({ type: "processing" });
    try {
      dispatch({
        type: "result",
        payload: await api.restoreObjects(state.opened.sessionId),
      });
      dispatch({ type: "select", payload: null });
    } catch (error) {
      dispatch({ type: "error", payload: errorMessage(error) });
    }
  }, [state.opened, state.result]);

  const setNotice = useCallback(
    (payload: string | null) => dispatch({ type: "notice", payload }),
    [],
  );
  const focusRoi = useCallback(() => dispatch({ type: "focusRoi" }), []);
  const fitImage = useCallback(() => dispatch({ type: "fit" }), []);
  const actualSize = useCallback(() => dispatch({ type: "actual" }), []);
  const setZoomPercent = useCallback(
    (payload: number) => dispatch({ type: "zoom", payload }),
    [],
  );
  const setTheme = useCallback(
    (payload: ThemeMode) => dispatch({ type: "theme", payload }),
    [],
  );
  const loadFixture = useCallback(
    (opened: OpenImageResponse, result: AnalysisResult) => {
      dispatch({ type: "opened", payload: opened });
      dispatch({ type: "result", payload: result });
    },
    [],
  );

  const value = useMemo<AnalysisStore>(
    () => ({
      state,
      openPath,
      openSessionPath,
      patchConfig,
      setViewerMode,
      setInteractionMode,
      setCalibrationLine,
      selectAt,
      setObjectExcluded,
      restoreObjects,
      setNotice,
      focusRoi,
      fitImage,
      actualSize,
      setZoomPercent,
      setTheme,
      loadFixture,
    }),
    [
      state,
      openPath,
      openSessionPath,
      patchConfig,
      setViewerMode,
      setInteractionMode,
      setCalibrationLine,
      selectAt,
      setObjectExcluded,
      restoreObjects,
      setNotice,
      focusRoi,
      fitImage,
      actualSize,
      setZoomPercent,
      setTheme,
      loadFixture,
    ],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useAnalysisStore(): AnalysisStore {
  const store = useContext(StoreContext);
  if (!store) {
    throw new Error("useAnalysisStore must be used within AnalysisStoreProvider");
  }
  return store;
}
