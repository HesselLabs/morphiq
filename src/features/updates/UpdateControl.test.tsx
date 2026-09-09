import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { I18nProvider } from "../../lib/i18n";
import { updateStorageKeys } from "../../stores/update-store";
import { UpdateControl } from "./UpdateControl";

const mocks = vi.hoisted(() => ({ check: vi.fn() }));
vi.mock("@tauri-apps/plugin-updater", () => ({ check: mocks.check }));
vi.mock("@tauri-apps/api/core", () => ({ isTauri: () => true }));
vi.mock("../../stores/analysis-store", () => ({
  useAnalysisStore: () => ({ state: { opened: null, revision: 0, processingState: "idle" } }),
}));

let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear();
  localStorage.setItem("morphiq.locale", "zh-CN");
  localStorage.setItem(updateStorageKeys.seen, "0.1.1");
  mocks.check.mockReset().mockResolvedValue(null);
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
async function render() {
  await act(async () => root.render(<I18nProvider><UpdateControl /></I18nProvider>));
}
async function click(label: string) {
  const button = [...container.querySelectorAll("button")].find((item) =>
    item.textContent === label || item.getAttribute("aria-label") === label);
  expect(button).toBeDefined();
  await act(async () => button!.click());
}

it("runs automatic checks after startup and six hours, and cleans up timers", async () => {
  await render();
  await act(async () => vi.advanceTimersByTimeAsync(9_999));
  expect(mocks.check).not.toHaveBeenCalled();
  await act(async () => vi.advanceTimersByTimeAsync(1));
  expect(mocks.check).toHaveBeenCalledTimes(1);
  await act(async () => vi.advanceTimersByTimeAsync(6 * 60 * 60 * 1000));
  expect(mocks.check).toHaveBeenCalledTimes(2);
});

it("respects disabled automatic checks while allowing a manual check", async () => {
  localStorage.setItem(updateStorageKeys.automatic, "false");
  await render();
  await act(async () => vi.advanceTimersByTimeAsync(30_000));
  expect(mocks.check).not.toHaveBeenCalled();
  await click("应用更新");
  expect(container.querySelector("dialog")?.open).toBe(true);
  await click("立即检查");
  expect(mocks.check).toHaveBeenCalledOnce();
  expect(container.textContent).toContain("当前已是最新版本");
});

it("shows completed update notes as inert text and dismisses them permanently", async () => {
  localStorage.setItem(updateStorageKeys.seen, "0.1.0");
  localStorage.setItem(updateStorageKeys.pending, JSON.stringify({ version: "0.1.1", notes: "<img src=x onerror=alert(1)> Release notes" }));
  await render();
  expect(container.textContent).toContain("更新成功");
  expect(container.textContent).toContain("<img src=x");
  expect(container.querySelector("img")).toBeNull();
  await click("知道了");
  expect(container.querySelector("dialog")?.open).toBe(false);
  expect(localStorage.getItem(updateStorageKeys.seen)).toBe("0.1.1");
});
