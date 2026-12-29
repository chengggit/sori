import { platform } from "../../platform";

export type AppVersionInfo = {
  version: string;
  development: boolean;
};

export type UpdateCheck = {
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  releaseUrl: string;
};

export function appVersion() {
  return platform.invoke<AppVersionInfo>("app:version");
}

export function checkForUpdates() {
  return platform.invoke<UpdateCheck>("updates:check");
}

export function openReleasePage(url: string) {
  return platform.invoke<null>("shell:openExternal", { url });
}
