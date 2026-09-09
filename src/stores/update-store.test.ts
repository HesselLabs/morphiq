import { beforeEach, describe, expect, it, vi } from "vitest";
import { UpdateStore, updateStorageKeys, type AvailableUpdate } from "./update-store";

function available(): AvailableUpdate {
  return {
    version: "0.1.2", body: "New measurement controls",
    download: vi.fn(async (progress) => {
      progress({ event: "Started", data: { contentLength: 100 } });
      progress({ event: "Progress", data: { chunkLength: 100 } });
    }),
    install: vi.fn(async () => {}), close: vi.fn(async () => {}),
  };
}

beforeEach(() => localStorage.clear());

describe("app updates", () => {
  it("shows first-launch notes once, without falsely claiming an update succeeded", () => {
    const first = new UpdateStore("0.1.1", localStorage, vi.fn());
    expect(first.getSnapshot().release?.updated).toBe(false);
    first.close();
    expect(new UpdateStore("0.1.1", localStorage, vi.fn()).getSnapshot().open).toBe(false);
  });

  it("retains an automatic-check opt-out across launches", () => {
    const store = new UpdateStore("0.1.1", localStorage, vi.fn());
    store.setAutomatic(false);
    expect(new UpdateStore("0.1.1", localStorage, vi.fn()).getSnapshot().automatic).toBe(false);
  });

  it("keeps automatic offline failures quiet but exposes them on manual retry", async () => {
    const check = vi.fn().mockRejectedValue(new Error("offline"));
    const store = new UpdateStore("0.1.1", localStorage, check);
    store.close();
    await store.check();
    expect(store.getSnapshot()).toMatchObject({ phase: "checkError", open: false });
    await store.check(true);
    expect(store.getSnapshot()).toMatchObject({ phase: "checkError", open: true });
  });

  it("deduplicates overlapping manual and automatic checks", async () => {
    let finish!: (update: null) => void;
    const check = vi.fn(() => new Promise<null>((resolve) => { finish = resolve; }));
    const store = new UpdateStore("0.1.1", localStorage, check);
    const pending = store.check();
    await store.check(true);
    expect(check).toHaveBeenCalledTimes(1);
    finish(null);
    await pending;
    expect(store.getSnapshot().phase).toBe("current");
  });

  it("never installs automatically and releases superseded updater resources", async () => {
    const update = available();
    const store = new UpdateStore("0.1.1", localStorage, vi.fn().mockResolvedValueOnce(update).mockResolvedValueOnce(null));
    await store.check();
    expect(store.getSnapshot().availableVersion).toBe("0.1.2");
    expect(update.install).not.toHaveBeenCalled();
    await store.check();
    expect(update.close).toHaveBeenCalledOnce();
    expect(store.getSnapshot().availableVersion).toBeNull();
  });

  it("persists notes before the installer exits and displays them once only on the matching version", async () => {
    const update = available();
    update.install = vi.fn(async () => {
      expect(JSON.parse(localStorage.getItem(updateStorageKeys.pending)!)).toEqual({ version: "0.1.2", notes: update.body });
    });
    const store = new UpdateStore("0.1.1", localStorage, async () => update);
    store.close();
    await store.check();
    await store.install();
    expect(store.getSnapshot()).toMatchObject({ phase: "installing", downloaded: 100, total: 100 });
    expect(new UpdateStore("0.1.1", localStorage, vi.fn()).getSnapshot().release).toBeNull();
    const upgraded = new UpdateStore("0.1.2", localStorage, vi.fn());
    expect(upgraded.getSnapshot().release).toEqual({ updated: true, notes: update.body });
    upgraded.close();
    expect(new UpdateStore("0.1.2", localStorage, vi.fn()).getSnapshot().release).toBeNull();
  });

  it("blocks installation on download/signature failure, then allows a retry", async () => {
    const update = available();
    vi.mocked(update.download).mockRejectedValueOnce(new Error("bad signature"));
    const store = new UpdateStore("0.1.1", localStorage, async () => update);
    await store.check();
    await store.install();
    expect(store.getSnapshot().phase).toBe("installError");
    expect(update.install).not.toHaveBeenCalled();
    expect(localStorage.getItem(updateStorageKeys.pending)).toBeNull();
    await store.install();
    expect(update.install).toHaveBeenCalledOnce();
  });

  it("clears pending success metadata when installer launch fails", async () => {
    const update = available();
    vi.mocked(update.install).mockRejectedValueOnce(new Error("access denied"));
    const store = new UpdateStore("0.1.1", localStorage, async () => update);
    await store.check();
    await store.install();
    expect(store.getSnapshot().phase).toBe("installError");
    expect(localStorage.getItem(updateStorageKeys.pending)).toBeNull();
  });

  it("handles corrupt saved metadata and prevents install when notes cannot be persisted", async () => {
    localStorage.setItem(updateStorageKeys.pending, "invalid json");
    const update = available();
    const store = new UpdateStore("0.1.1", {
      getItem: (key) => localStorage.getItem(key),
      setItem: () => { throw new Error("storage blocked"); }, removeItem: vi.fn(),
    }, async () => update);
    await store.check();
    await store.install();
    expect(store.getSnapshot().phase).toBe("installError");
    expect(update.install).not.toHaveBeenCalled();
  });
});
