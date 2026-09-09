import type { DownloadEvent } from "@tauri-apps/plugin-updater";

export const updateStorageKeys = {
  automatic: "morphiq.updates.automatic",
  seen: "morphiq.updates.seenVersion",
  pending: "morphiq.updates.pending",
};

export interface AvailableUpdate {
  version: string;
  body?: string;
  download(onEvent: (event: DownloadEvent) => void, options: { timeout: number }): Promise<void>;
  install(options: { restartAfterInstall: boolean }): Promise<void>;
  close(): Promise<void>;
}

type Phase = "idle" | "checking" | "current" | "available" | "downloading" | "installing" | "checkError" | "installError";
export interface UpdateState {
  phase: Phase;
  automatic: boolean;
  open: boolean;
  version: string;
  availableVersion: string | null;
  notes: string | null;
  release: { updated: boolean; notes: string | null } | null;
  downloaded: number;
  total: number | null;
}

export class UpdateStore {
  private listeners = new Set<() => void>();
  private update: AvailableUpdate | null = null;
  private running = false;
  private state: UpdateState;

  constructor(
    version: string,
    private storage: Pick<Storage, "getItem" | "setItem" | "removeItem">,
    private checkUpdate: () => Promise<AvailableUpdate | null>,
  ) {
    const seen = this.read(updateStorageKeys.seen);
    let pending: { version?: unknown; notes?: unknown } | null = null;
    try { pending = JSON.parse(this.read(updateStorageKeys.pending) ?? "null"); } catch { /* Old or corrupt state. */ }
    const completed = pending?.version === version;
    this.state = {
      phase: "idle", automatic: this.read(updateStorageKeys.automatic) !== "false",
      open: seen !== version, version, availableVersion: null, notes: null,
      release: seen !== version ? {
        updated: completed || seen !== null,
        notes: completed && typeof pending?.notes === "string" ? pending.notes : null,
      } : null,
      downloaded: 0, total: null,
    };
  }

  private read(key: string) {
    try { return this.storage.getItem(key); } catch { return null; }
  }

  private patch(patch: Partial<UpdateState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((listener) => listener());
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  getSnapshot = () => this.state;
  show = () => this.patch({ open: true });
  close = () => {
    if (this.state.phase === "downloading" || this.state.phase === "installing") return;
    if (this.state.release) {
      try {
        this.storage.setItem(updateStorageKeys.seen, this.state.version);
        this.storage.removeItem(updateStorageKeys.pending);
      } catch { /* The release notes can still be dismissed for this session. */ }
    }
    this.patch({ open: false, release: null });
  };
  setAutomatic = (automatic: boolean) => {
    try { this.storage.setItem(updateStorageKeys.automatic, String(automatic)); } catch { /* Session preference remains usable. */ }
    this.patch({ automatic });
  };

  check = async (manual = false) => {
    if (manual) this.show();
    if (this.running) return;
    this.running = true;
    this.patch({ phase: "checking" });
    try {
      const next = await this.checkUpdate();
      const previous = this.update;
      this.update = next;
      if (previous) void previous.close().catch(() => {});
      this.patch({
        phase: next ? "available" : "current",
        availableVersion: next?.version ?? null,
        notes: next?.body ?? null,
        open: this.state.open || next !== null,
      });
    } catch {
      // Keep automatic network failures quiet; the update panel provides retry.
      this.patch({ phase: "checkError" });
    } finally {
      this.running = false;
    }
  };

  install = async () => {
    if (!this.update || this.running) return;
    this.running = true;
    this.patch({ phase: "downloading", downloaded: 0, total: null });
    try {
      await this.update.download((event) => {
        if (event.event === "Started") {
          this.patch({ total: event.data.contentLength ?? null, downloaded: 0 });
        } else if (event.event === "Progress") {
          this.patch({ downloaded: this.state.downloaded + event.data.chunkLength });
        }
      }, { timeout: 300_000 });
      // Persist before Windows exits the process. A failed installer cannot show
      // success: startup requires the actual app version to match this record.
      this.storage.setItem(updateStorageKeys.pending, JSON.stringify({
        version: this.update.version, notes: this.update.body ?? null,
      }));
      this.patch({ phase: "installing" });
      await this.update.install({ restartAfterInstall: true });
    } catch {
      try { this.storage.removeItem(updateStorageKeys.pending); } catch { /* Startup checks the installed version as well. */ }
      this.patch({ phase: "installError" });
    } finally {
      this.running = false;
    }
  };
}
