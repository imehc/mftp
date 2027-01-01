// @vitest-environment happy-dom
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { BackupProgress } from "~/bindings";
import type { ExportSection, ImportPreview, ImportReport } from "~/types";

const mocks = vi.hoisted(() => ({
  readTextFile: vi.fn(),
  pickFilePathNative: vi.fn(),
  downloadBlob: vi.fn(),
  dataExport: vi.fn(),
  dataImport: vi.fn(),
  dataInspect: vi.fn(),
  listenBackupProgress: vi.fn(),
}));

vi.mock("@tauri-apps/plugin-fs", () => ({
  readTextFile: mocks.readTextFile,
}));

vi.mock("~/lib/files", () => ({
  baseName: (path: string) => path.split("/").pop() ?? path,
  downloadBlob: mocks.downloadBlob,
  pickFilePathNative: mocks.pickFilePathNative,
}));

vi.mock("~/lib/ipc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("~/lib/ipc")>();
  return {
    ...actual,
    dataExport: mocks.dataExport,
    dataImport: mocks.dataImport,
    dataInspect: mocks.dataInspect,
  };
});

vi.mock("~/lib/events", () => ({
  listenBackupProgress: mocks.listenBackupProgress,
}));

vi.mock("~/lib/query-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("~/lib/query-client")>();
  return {
    ...actual,
    invalidateData: vi.fn(async () => {}),
  };
});

import { type BackupController, useBackup } from "./use-backup";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function flush() {
  for (let i = 0; i < 8; i++) await Promise.resolve();
}

describe("数据备份默认加密策略与阶段反馈", () => {
  let host: HTMLDivElement;
  let root: Root;
  let latest: BackupController | null = null;

  function Harness() {
    latest = useBackup();
    return null;
  }

  beforeEach(() => {
    latest = null;
    vi.resetAllMocks();
    i18n.loadAndActivate({ locale: "zh-CN", messages: {} });
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    host.remove();
  });

  async function mount() {
    await act(async () => {
      root.render(
        <I18nProvider i18n={i18n}>
          <Harness />
        </I18nProvider>,
      );
    });
  }

  it("包含密码库或主机时默认开启加密，取消两项后自动关闭，且尊重用户手动切换", async () => {
    await mount();

    expect(latest?.encrypted).toBe(true);
    expect(latest?.hasSensitiveSelected).toBe(true);

    // 取消勾选密码库与主机后自动关闭默认加密
    await act(async () => {
      latest!.toggle("vault");
    });
    expect(latest?.encrypted).toBe(true);

    await act(async () => {
      latest!.toggle("hosts");
    });
    expect(latest?.hasSensitiveSelected).toBe(false);
    expect(latest?.encrypted).toBe(false);

    // 重新勾选敏感分区后再次自动开启
    await act(async () => {
      latest!.toggle("vault");
    });
    expect(latest?.encrypted).toBe(true);

    // 用户手动关闭后，即使再勾选主机也不应强行改回开启
    await act(async () => {
      latest!.setEncrypted(false);
    });
    expect(latest?.encrypted).toBe(false);

    await act(async () => {
      latest!.toggle("hosts");
    });
    expect(latest?.encrypted).toBe(false);
    expect(latest?.hasSensitiveSelected).toBe(true);
  });

  it("导出按真实阶段更新文案并在落盘阶段释放后端监听", async () => {
    await mount();
    await act(async () => {
      latest!.setEncrypted(false);
    });

    const unlisten = vi.fn();
    let emit!: (progress: BackupProgress) => void;
    const pendingExport = deferred<string>();
    const pendingSave = deferred<boolean>();

    mocks.listenBackupProgress.mockImplementation(
      async (
        _requestId: string,
        receive: (progress: BackupProgress) => void,
      ) => {
        emit = receive;
        return unlisten;
      },
    );
    mocks.dataExport.mockReturnValueOnce(pendingExport.promise);
    mocks.downloadBlob.mockReturnValueOnce(pendingSave.promise);

    let done!: Promise<void>;
    await act(async () => {
      done = latest!.exportBackup();
      await flush();
    });
    expect(mocks.listenBackupProgress.mock.calls[0][0]).toBe(
      mocks.dataExport.mock.calls[0][2],
    );

    await act(async () => {
      emit({
        operation: "export",
        stage: "readingSection",
        section: "todo",
        completedSections: 1,
        totalSections: 2,
      });
    });
    expect(latest?.statusLabel).toBe("正在读取待办 (1/2)…");

    await act(async () => {
      emit({ operation: "export", stage: "serializing" });
    });
    expect(latest?.statusLabel).toBe("正在生成备份文件…");

    pendingExport.resolve('{"app":"mftp"}');
    await act(async () => {
      await flush();
    });
    expect(unlisten).toHaveBeenCalledTimes(1);
    expect(latest?.saving).toBe(true);
    expect(latest?.statusLabel).toBe("正在保存备份文件…");

    pendingSave.resolve(true);
    await act(async () => {
      await done;
    });
    expect(latest?.busy).toBe(false);
    expect(latest?.statusLabel).toBeNull();
  });

  it("选择文件按选择、读取、校验三阶段切换，导入仅在提交返回后展示完成", async () => {
    await mount();

    const pendingPick = deferred<string | null>();
    const pendingRead = deferred<string>();
    const pendingInspect = deferred<ImportPreview>();
    mocks.pickFilePathNative.mockReturnValueOnce(pendingPick.promise);
    mocks.readTextFile.mockReturnValueOnce(pendingRead.promise);
    mocks.dataInspect.mockReturnValueOnce(pendingInspect.promise);

    let pickDone!: Promise<void>;
    await act(async () => {
      pickDone = latest!.pick();
      await flush();
    });
    expect(latest?.pickStage).toBe("picking");

    pendingPick.resolve("/tmp/mftp-export.json");
    await act(async () => {
      await flush();
    });
    expect(latest?.pickStage).toBe("reading");

    const legacy = "legacy" as ExportSection;
    pendingRead.resolve('{"app":"mftp","sections":{"todo":[],"legacy":[]}}');
    await act(async () => {
      await flush();
    });
    expect(latest?.pickStage).toBe("inspecting");

    pendingInspect.resolve({ encrypted: false, sections: ["todo", legacy] });
    await act(async () => {
      await pickDone;
    });
    expect(latest?.pickStage).toBeNull();
    expect(latest?.file?.name).toBe("mftp-export.json");

    const unlisten = vi.fn();
    let emit!: (progress: BackupProgress) => void;
    const pendingImport = deferred<ImportReport>();
    mocks.listenBackupProgress.mockImplementation(
      async (
        _requestId: string,
        receive: (progress: BackupProgress) => void,
      ) => {
        emit = receive;
        return unlisten;
      },
    );
    mocks.dataImport.mockReturnValueOnce(pendingImport.promise);

    let importDone!: Promise<void>;
    await act(async () => {
      importDone = latest!.importBackup();
      await flush();
    });

    await act(async () => {
      emit({
        operation: "import",
        stage: "importingSection",
        section: "todo",
        completedSections: 1,
        totalSections: 2,
      });
    });
    expect(latest?.statusLabel).toBe("正在写入待办 (1/2)…");
    expect(latest?.report).toBeNull();

    await act(async () => {
      emit({
        operation: "import",
        stage: "importingSection",
        section: legacy,
        completedSections: 2,
        totalSections: 2,
      });
    });
    expect(latest?.statusLabel).toBe("正在写入其他应用数据 (2/2)…");
    expect(latest?.report).toBeNull();

    await act(async () => {
      emit({ operation: "import", stage: "committing" });
    });
    expect(latest?.statusLabel).toBe("正在提交数据…");
    expect(latest?.report).toBeNull();

    pendingImport.resolve({
      sections: [
        { section: "todo", inserted: 1, updated: 0 },
        { section: legacy, inserted: 0, updated: 1 },
      ],
    });
    await act(async () => {
      await importDone;
    });
    expect(unlisten).toHaveBeenCalledTimes(1);
    expect(latest?.busy).toBe(false);
    expect(latest?.report?.sections).toEqual([
      { section: "todo", inserted: 1, updated: 0 },
      { section: legacy, inserted: 0, updated: 1 },
    ]);
  });
});
