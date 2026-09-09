import type { ViewerMode } from "../types/analysis";

export type UnmodifiedAppShortcut = ViewerMode | "fit";

function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== "object") return false;
  const element = target as { tagName?: unknown; isContentEditable?: unknown };
  if (element.isContentEditable === true) return true;
  if (typeof element.tagName !== "string") return false;
  return ["INPUT", "TEXTAREA", "SELECT"].includes(element.tagName.toUpperCase());
}

export function unmodifiedAppShortcut(
  key: string,
  target: EventTarget | null,
  isComposing = false,
): UnmodifiedAppShortcut | null {
  if (isComposing || isEditableTarget(target)) return null;
  const normalized = key.toLowerCase();
  if (normalized === "f") return "fit";
  return ({ "1": "original", "2": "mask", "3": "overlay" } as const)[
    normalized as "1" | "2" | "3"
  ] ?? null;
}
