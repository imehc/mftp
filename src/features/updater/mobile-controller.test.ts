import { afterEach, beforeEach, expect, it, vi } from "vitest";

const ipc = vi.hoisted(() => ({
  androidUpdateCheck: vi.fn(),
  androidUpdateDiscard: vi.fn(),
  androidUpdateDownload: vi.fn(),
  androidUpdateInstall: vi.fn(),
  androidUpdateOpenInstallSettings: vi.fn(),
}));

vi.mock("~/lib/ipc", () => ipc);
vi.mock("~/lib/platform", () => ({ isAndroidPlatform: () => true }));
vi.mock("@tauri-apps/api/event", () => ({ listen: async () => vi.fn() }));
vi.mock("~/i18n/translate", () => ({ translate: vi.fn() }));

let controller: typeof import("./mobile-controller");
let store: typeof import("~/store/updater");

const update = {
  currentVersion: "0.3.0",
  currentVersionCode: 3000,
  version: "0.3.1",
  versionCode: 3001,
  url: "https://example.invalid/update.apk",
  sha256: "a".repeat(64),
  notes: "更新说明",
  available: true,
  size: 1024,
  resumeBytes: 0,
};

beforeEach(async () => {
  vi.resetModules();
  vi.resetAllMocks();
  vi.stubGlobal("window", { __TAURI_INTERNALS__: {} });
  controller = await import("./mobile-controller");
  store = await import("~/store/updater");
  ipc.androidUpdateCheck.mockResolvedValue(update);
  ipc.androidUpdateDownload.mockResolvedValue({
    path: "update.apk",
    versionCode: update.versionCode,
    downloaded: update.size,
    total: update.size,
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function prepareInstall() {
  await controller.checkForUpdateManually();
  await controller.startUpdateDownload();
}

it("下载中断后保留后端确认的字节数，直接续传无需重新检查", async () => {
  ipc.androidUpdateDownload.mockRejectedValueOnce({
    kind: "external",
    code: "updater:download_failed",
    message: "Incomplete response",
    args: { resumeBytes: "400" },
  });
  await prepareInstall();
  expect(store.useUpdaterStore.getState()).toMatchObject({
    status: "available",
    downloaded: 400,
    error: { code: "updater:download_interrupted" },
  });
  const task = controller.startUpdateDownload();
  expect(store.useUpdaterStore.getState().downloaded).toBe(400);
  await task;
  expect(store.useUpdaterStore.getState()).toMatchObject({
    status: "ready",
    downloaded: 1024,
    error: null,
  });
  expect(ipc.androidUpdateCheck).toHaveBeenCalledOnce();
  expect(ipc.androidUpdateDownload).toHaveBeenCalledTimes(2);
});

it("重新启动后读取磁盘进度，切换目标版本时重置", async () => {
  ipc.androidUpdateCheck.mockResolvedValueOnce({ ...update, resumeBytes: 500 });
  await controller.checkForUpdateManually();
  expect(store.useUpdaterStore.getState().downloaded).toBe(500);
  ipc.androidUpdateCheck.mockResolvedValueOnce({
    ...update,
    versionCode: 3002,
  });
  await controller.checkForUpdateManually();
  expect(store.useUpdaterStore.getState().downloaded).toBe(0);
});

it("校验失败没有可用断点时重新检查，不能直接安装", async () => {
  ipc.androidUpdateDownload.mockRejectedValueOnce({
    kind: "external",
    code: "updater:download_failed",
    message: "Invalid checksum",
    args: {},
  });
  await prepareInstall();
  await controller.restartToApplyUpdate();
  expect(store.useUpdaterStore.getState()).toMatchObject({
    status: "error",
    downloaded: 0,
  });
  expect(ipc.androidUpdateInstall).not.toHaveBeenCalled();
});

it("授权返回后手动安装，取消再试复用已校验的包和目标版本", async () => {
  await prepareInstall();
  ipc.androidUpdateInstall
    .mockResolvedValueOnce({ outcome: "permission_required" })
    .mockResolvedValueOnce({ outcome: "cancelled" })
    .mockResolvedValueOnce({ outcome: "installed" });
  await controller.restartToApplyUpdate();
  expect(ipc.androidUpdateOpenInstallSettings).toHaveBeenCalledOnce();
  expect(ipc.androidUpdateInstall).toHaveBeenCalledOnce();
  expect(store.useUpdaterStore.getState()).toMatchObject({
    status: "ready",
    error: null,
  });
  await controller.restartToApplyUpdate();
  expect(store.useUpdaterStore.getState()).toMatchObject({
    status: "ready",
    error: null,
  });
  await controller.restartToApplyUpdate();
  expect(ipc.androidUpdateInstall).toHaveBeenLastCalledWith("update.apk", 3001);
  expect(ipc.androidUpdateDownload).toHaveBeenCalledOnce();
  expect(ipc.androidUpdateDiscard).not.toHaveBeenCalled();
  expect(store.useUpdaterStore.getState()).toMatchObject({
    status: "current",
    installed: true,
    currentVersion: "0.3.1",
    version: null,
  });
  await controller.restartToApplyUpdate();
  expect(ipc.androidUpdateInstall).toHaveBeenCalledTimes(3);
});

it("权限未授予时提示开启权限并保留安装入口", async () => {
  await prepareInstall();
  ipc.androidUpdateInstall.mockResolvedValue({
    outcome: "permission_required",
  });
  ipc.androidUpdateOpenInstallSettings.mockRejectedValue({
    kind: "external",
    code: "updater:install_permission",
    message: "Permission required",
    args: {},
  });
  await controller.restartToApplyUpdate();
  expect(store.useUpdaterStore.getState()).toMatchObject({
    status: "ready",
    error: { code: "updater:install_permission" },
  });
});

it("安装包无效时清除失效路径，重新检查后可以再次下载", async () => {
  await prepareInstall();
  ipc.androidUpdateInstall.mockRejectedValue({
    kind: "external",
    code: "updater:invalid_apk",
    message: "Invalid package",
    args: {},
  });
  await controller.restartToApplyUpdate();
  expect(store.useUpdaterStore.getState()).toMatchObject({
    status: "error",
    error: { code: "updater:invalid_apk" },
  });
  expect(ipc.androidUpdateDiscard).toHaveBeenCalledWith("update.apk");
  await controller.checkForUpdateManually();
  expect(store.useUpdaterStore.getState().status).toBe("available");
  await controller.startUpdateDownload();
  expect(ipc.androidUpdateDownload).toHaveBeenCalledTimes(2);
});

it("重新检查时只有版本、摘要和大小都一致才保留安装入口", async () => {
  await prepareInstall();
  ipc.androidUpdateCheck.mockResolvedValueOnce({
    ...update,
    sha256: update.sha256.toUpperCase(),
  });
  await controller.checkForUpdateManually();
  expect(store.useUpdaterStore.getState().status).toBe("ready");
  expect(ipc.androidUpdateDiscard).not.toHaveBeenCalled();
  ipc.androidUpdateCheck.mockResolvedValueOnce({ ...update, size: 2048 });
  await controller.checkForUpdateManually();
  expect(store.useUpdaterStore.getState().status).toBe("available");
  expect(ipc.androidUpdateDiscard).toHaveBeenCalledWith("update.apk");
});
