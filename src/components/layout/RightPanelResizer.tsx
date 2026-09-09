import { useRef, type KeyboardEvent, type PointerEvent } from "react";
import {
  RIGHT_PANEL_DEFAULT_WIDTH,
  clampRightPanelWidth,
  rightPanelWidthBounds,
} from "../../lib/panel-layout";

interface RightPanelResizerProps {
  width: number;
  label: string;
  onCommit(width: number): void;
}

interface DragState {
  startX: number;
  startWidth: number;
  currentWidth: number;
  workspace: HTMLElement;
}

function panelWidthFromWorkspace(workspace: HTMLElement, fallback: number): number {
  const panel = workspace.querySelector<HTMLElement>(".right-panel");
  return panel?.getBoundingClientRect().width ?? fallback;
}

export function RightPanelResizer({ width, label, onCommit }: RightPanelResizerProps) {
  const dragRef = useRef<DragState | null>(null);
  const bounds = rightPanelWidthBounds(window.innerWidth);
  const displayedWidth = clampRightPanelWidth(width, window.innerWidth);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const workspace = event.currentTarget.parentElement;
    if (!workspace) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const startWidth = panelWidthFromWorkspace(workspace, width);
    dragRef.current = {
      startX: event.clientX,
      startWidth,
      currentWidth: startWidth,
      workspace,
    };
    workspace.classList.add("is-resizing-right-panel");
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const next = clampRightPanelWidth(
      drag.startWidth + drag.startX - event.clientX,
      window.innerWidth,
    );
    drag.currentWidth = next;
    drag.workspace.style.setProperty("--right-panel-width", `${next}px`);
    event.currentTarget.setAttribute("aria-valuenow", String(Math.round(next)));
  };

  const finishDrag = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    drag.workspace.classList.remove("is-resizing-right-panel");
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    dragRef.current = null;
    onCommit(Math.round(drag.currentWidth));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const workspace = event.currentTarget.parentElement;
    if (!workspace) return;
    const current = panelWidthFromWorkspace(workspace, width);
    const step = event.shiftKey ? 32 : 16;
    let next: number | null = null;
    if (event.key === "ArrowLeft") next = current + step;
    if (event.key === "ArrowRight") next = current - step;
    if (event.key === "Home") next = rightPanelWidthBounds(window.innerWidth).min;
    if (event.key === "End") next = rightPanelWidthBounds(window.innerWidth).max;
    if (next === null) return;
    event.preventDefault();
    onCommit(clampRightPanelWidth(next, window.innerWidth));
  };

  return (
    <div
      className="right-panel-resizer"
      role="separator"
      aria-label={label}
      aria-orientation="vertical"
      aria-valuemin={bounds.min}
      aria-valuemax={bounds.max}
      aria-valuenow={Math.round(displayedWidth)}
      tabIndex={0}
      title={label}
      onDoubleClick={() => onCommit(RIGHT_PANEL_DEFAULT_WIDTH)}
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
    />
  );
}
