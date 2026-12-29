import { ui } from "$lib/ui-state.svelte";
import { appVersion, checkForUpdates, openReleasePage } from "./commands";

const LAST_CHECKED_KEY = "sori-update-last-checked";
const DISMISSED_KEY = "sori-update-dismissed-version";
const CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;

export type UpdateStatus = "idle" | "checking" | "up-to-date" | "available" | "error";

function readLastChecked() {
  const value = Number(localStorage.getItem(LAST_CHECKED_KEY));
  return Number.isFinite(value) && value > 0 ? value : 0;
}

class UpdatesModel {
  currentVersion = $state("");
  latestVersion = $state("");
  releaseUrl = $state("");
  status = $state<UpdateStatus>("idle");
  error = $state("");
  development = $state(false);
  dismissedVersion = $state(localStorage.getItem(DISMISSED_KEY) ?? "");
  private active = false;
  private pending: Promise<boolean> | null = null;
  private manualPending = false;
  private previousStatus: UpdateStatus = "idle";

  get showNotice() {
    return (
      this.status === "available" &&
      !!this.latestVersion &&
      this.latestVersion !== this.dismissedVersion
    );
  }

  start() {
    if (this.active) return () => {};
    this.active = true;
    void this.initialize();
    return () => {
      this.active = false;
    };
  }

  private async initialize() {
    const loaded = await this.loadVersion();
    if (!this.active || !loaded || this.development) return;
    if (!ui.checkUpdatesAutomatically) return;
    const last = readLastChecked();
    if (last && Date.now() - last < CHECK_INTERVAL_MS) return;
    await this.check(false);
  }

  async loadVersion() {
    const reply = await appVersion();
    if (
      !this.active ||
      !reply.ok ||
      !reply.data ||
      typeof reply.data.version !== "string" ||
      typeof reply.data.development !== "boolean"
    ) {
      return false;
    }
    this.currentVersion = reply.data.version;
    this.development = reply.data.development;
    return true;
  }

  check(manual = true) {
    if (manual) this.manualPending = true;
    if (this.pending) return this.pending;
    this.previousStatus = this.status;
    this.status = "checking";
    this.error = "";
    this.pending = this.runCheck().finally(() => {
      this.pending = null;
      this.manualPending = false;
    });
    return this.pending;
  }

  private async runCheck() {
    const manual = this.manualPending;
    const reply = await checkForUpdates();
    localStorage.setItem(LAST_CHECKED_KEY, String(Date.now()));
    if (!this.active) return false;
    if (!reply.ok || !reply.data) {
      return this.failed(manual, reply.error);
    }
    const data = reply.data;
    if (
      typeof data.currentVersion !== "string" ||
      typeof data.latestVersion !== "string" ||
      typeof data.updateAvailable !== "boolean" ||
      typeof data.releaseUrl !== "string"
    ) {
      return this.failed(manual, "Couldn't read the update information.");
    }
    this.currentVersion = data.currentVersion || this.currentVersion;
    this.latestVersion = data.latestVersion;
    this.releaseUrl = data.releaseUrl;
    this.status = data.updateAvailable ? "available" : "up-to-date";
    this.error = "";
    return true;
  }

  private failed(manual: boolean, message?: string) {
    if (manual) {
      this.status = "error";
      this.error = message || "Couldn't check for updates. Try again later.";
    } else {
      this.status = this.previousStatus === "checking" ? "idle" : this.previousStatus;
    }
    return false;
  }

  async openRelease() {
    if (!this.releaseUrl) return false;
    const reply = await openReleasePage(this.releaseUrl);
    if (!reply.ok && this.status === "available") this.error = reply.error;
    return reply.ok;
  }

  dismiss() {
    if (!this.latestVersion) return;
    this.dismissedVersion = this.latestVersion;
    localStorage.setItem(DISMISSED_KEY, this.latestVersion);
  }
}

export const updates = new UpdatesModel();
