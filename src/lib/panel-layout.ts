export const RIGHT_PANEL_DEFAULT_WIDTH = 360;
export const RIGHT_PANEL_STORAGE_KEY = "morphiq.rightPanelWidth:v1";

export interface PanelWidthBounds {
  min: number;
  max: number;
}

export function rightPanelWidthBounds(viewportWidth: number): PanelWidthBounds {
  if (viewportWidth <= 980) return { min: 248, max: 248 };
  if (viewportWidth <= 1180) return { min: 280, max: 320 };
  if (viewportWidth < 1440) return { min: 300, max: 340 };
  return { min: 320, max: 420 };
}

export function clampRightPanelWidth(width: number, viewportWidth: number): number {
  const bounds = rightPanelWidthBounds(viewportWidth);
  return Math.min(bounds.max, Math.max(bounds.min, width));
}

export function normalizeStoredRightPanelWidth(value: string | null): number {
  if (value === null) return RIGHT_PANEL_DEFAULT_WIDTH;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return RIGHT_PANEL_DEFAULT_WIDTH;
  return Math.min(420, Math.max(300, Math.round(parsed)));
}
