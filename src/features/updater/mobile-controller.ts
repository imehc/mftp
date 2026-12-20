import { listen, type UnlistenFn } from "@tauri-apps/api/event";

import type { AndroidUpdateInfo, AndroidUpdateProgress } from "~/bindings";
import { frontendError, toIpcError } from "~/lib/errors";
import { ANDROID_UPDATER_PROGRESS } from "~/lib/events";
import {
  androidUpdateCheck,
  androidUpdateDiscard,
  androidUpdateDownload,
  androidUpdateInstall,
  androidUpdateOpenInstallSettings,
} from "~/lib/ipc";
import { isAndroidPlatform } from "~/lib/platform";
import {
  initialUpdaterState,
  resetUpdaterState,
  setUpdaterState,
  useUpdaterStore,
} from "~/store/updater";

import { prepareReleaseNotes } from "./release-notes";

let checkedOnLaunch = false;
let checkTask: Promise<void> | null = null;
let downloadTask: Promise<void> | null = null;
let installTask: Promise<void> | null = null;
let progressUnlisten: UnlistenFn | null = null;
let updatePath: string | null = null;
let updateInfo: AndroidUpdateInfo | null = null;

function supported() {
  return (
    typeof window !== "undefined" &&
    "__TAURI_INTERNALS__" in window &&
    isAndroidPlatform()
  );
}

function errorFor(
  error: unknown,
  code:
    | "updater:check_failed"
    | "updater:download_failed"
    | "updater:install_failed",
) {
  const payload = toIpcError(error).payload;
  if (
    ["frontend:error", "frontend:unknown", "legacy:raw"].includes(payload.code)
  )
    return frontendError(code, code);
  return payload;
}

export function openUpdaterDialog() {
  setUpdaterState({ dialogOpen: true });
}

export function closeUpdaterDialog() {
  if (useUpdaterStore.getState().status === "current") resetUpdaterState();
  else setUpdaterState({ dialogOpen: false });
}

export function checkForUpdateOnLaunch() {
  if (
    checkedOnLaunch ||
    !import.meta.env.PROD ||
    !supported() ||
    useUpdaterStore.getState().status !== "idle"
  )
    return;
  checkedOnLaunch = true;
  return beginCheck(false);
}

export function checkForUpdateManually() {
  if (!supported()) return Promise.resolve();
  openUpdaterDialog();
  if (checkTask) return checkTask;
  if (downloadTask) return downloadTask;
  if (installTask) return installTask;
  return beginCheck(true);
}

function beginCheck(manual: boolean) {
  setUpdaterState({
    ...initialUpdaterState,
    status: "checking",
    dialogOpen: manual,
  });
  checkTask = performCheck(manual).finally(() => {
    checkTask = null;
  });
  return checkTask;
}

async function discardCachedUpdate() {
  const path = updatePath;
  updatePath = null;
  if (!path) return;
  try {
    await androidUpdateDiscard(path);
  } catch {
    // 系统可能已经清理了缓存。保留原始安装错误，不再使用旧路径。
    console.warn("Could not remove the cached Android update");
  }
}

async function performCheck(manual: boolean) {
  try {
    const info = await androidUpdateCheck();
    if (
      !info.available ||
      updateInfo?.versionCode !== info.versionCode ||
      updateInfo.size !== info.size ||
      updateInfo.sha256.toLowerCase() !== info.sha256.toLowerCase()
    )
      await discardCachedUpdate();
    updateInfo = info;
    if (!info.available) {
      setUpdaterState({
        status:
          manual || useUpdaterStore.getState().dialogOpen ? "current" : "idle",
        currentVersion: info.currentVersion,
      });
      return;
    }
    const notes = prepareReleaseNotes(info.notes);
    setUpdaterState({
      status: updatePath ? "ready" : "available",
      version: info.version,
      currentVersion: info.currentVersion,
      releaseNotes: notes.text,
      notesTruncated: notes.truncated,
      total: info.size,
      downloaded: updatePath ? info.size : info.resumeBytes,
      error: null,
    });
  } catch (error) {
    if (manual || useUpdaterStore.getState().dialogOpen)
      setUpdaterState({
        status: "error",
        error: errorFor(error, "updater:check_failed"),
      });
    else resetUpdaterState();
  }
}

export function startUpdateDownload() {
  if (
    !supported() ||
    downloadTask ||
    useUpdaterStore.getState().status !== "available" ||
    !updateInfo?.available
  )
    return Promise.resolve();
  setUpdaterState({
    status: "downloading",
    phase: "connecting",
    connectionSlow: false,
    total: updateInfo.size,
    error: null,
  });
  downloadTask = download(updateInfo).finally(() => {
    downloadTask = null;
  });
  return downloadTask;
}

async function download(info: AndroidUpdateInfo) {
  let unlisten: UnlistenFn | null = null;
  try {
    unlisten = await listen<AndroidUpdateProgress>(
      ANDROID_UPDATER_PROGRESS,
      (event) => {
        if (!unlisten || progressUnlisten !== unlisten) return;
        const payload = event.payload;
        setUpdaterState({
          phase:
            payload.phase === "verifying"
              ? "verifying"
              : payload.phase === "downloading"
                ? "downloading"
                : "connecting",
          downloaded: payload.downloaded,
          total: payload.total,
          connectionSlow: false,
        });
      },
    );
    progressUnlisten = unlisten;
    const result = await androidUpdateDownload({
      url: info.url,
      size: info.size,
      sha256: info.sha256,
      versionCode: info.versionCode,
    });
    updatePath = result.path;
    setUpdaterState({
      status: "ready",
      phase: "verifying",
      downloaded: result.downloaded,
      total: result.total,
      error: null,
    });
  } catch (error) {
    updatePath = null;
    const failure = errorFor(error, "updater:download_failed");
    const bytes = Number(failure.args.resumeBytes);
    const resumable =
      Number.isSafeInteger(bytes) && bytes > 0 && bytes <= info.size;
    setUpdaterState({
      status: resumable ? "available" : "error",
      downloaded: resumable ? bytes : 0,
      error:
        resumable && failure.code === "updater:download_failed"
          ? frontendError(
              "updater:download_interrupted",
              "Android update download interrupted",
            )
          : failure,
    });
  } finally {
    if (progressUnlisten === unlisten) progressUnlisten = null;
    if (unlisten) unlisten();
  }
}

export function restartToApplyUpdate() {
  if (
    !supported() ||
    installTask ||
    useUpdaterStore.getState().status !== "ready" ||
    !updatePath ||
    !updateInfo?.available
  )
    return Promise.resolve();
  setUpdaterState({ status: "restarting", error: null });
  installTask = install(updatePath, updateInfo).finally(() => {
    installTask = null;
  });
  return installTask;
}

async function install(path: string, info: AndroidUpdateInfo) {
  try {
    const result = await androidUpdateInstall(path, info.versionCode);
    if (
      result.outcome === "permission_required" ||
      result.outcome === "cancelled"
    ) {
      // 授权后回到待安装状态，由用户再次确认安装。
      if (result.outcome === "permission_required")
        await androidUpdateOpenInstallSettings();
      setUpdaterState({ status: "ready", error: null });
      return;
    }
    if (result.outcome !== "installed") {
      setUpdaterState({
        status: "ready",
        error: frontendError(
          "updater:install_failed",
          "Android update installation did not complete",
        ),
      });
      return;
    }
    updatePath = null;
    updateInfo = null;
    setUpdaterState({
      ...initialUpdaterState,
      dialogOpen: useUpdaterStore.getState().dialogOpen,
      installed: true,
      status: "current",
      currentVersion: info.version,
    });
  } catch (error) {
    const failure = errorFor(error, "updater:install_failed");
    if (failure.code === "updater:invalid_apk") {
      await discardCachedUpdate();
      setUpdaterState({ status: "error", error: failure, downloaded: 0 });
      return;
    }
    setUpdaterState({
      status: "ready",
      error: failure,
    });
  }
}
