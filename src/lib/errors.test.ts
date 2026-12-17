import { i18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { expect, test } from "vitest";

import type { AppError, LanTransferTask } from "~/bindings";
import { describeError, IpcError, toIpcError } from "~/lib/errors";
import {
  backendExternalErrorMessages,
  customErrorMessages,
  unknownErrorMessage,
} from "~/lib/errors/messages";
import {
  appDataReset,
  diagnosticsClear,
  lanTransferTasks,
  sftpDownload,
  sftpList,
} from "~/lib/ipc";
import { useTransfersStore } from "~/store/transfers";

const custom: AppError = {
  kind: "custom",
  code: "sftp:archive_unsafe_path",
  message: "Archive contains an unsafe path",
  args: { path: "目录/文件.txt" },
};
const external: AppError = {
  kind: "external",
  code: "io:permission_denied",
  message: "Permission denied",
  args: { osCode: "13" },
};
const descriptor = customErrorMessages["sftp:archive_unsafe_path"];
const retained = toIpcError(custom);
const transferId = "sftp-error-test";
i18n.load("zh-CN", { [descriptor.id]: ["压缩包路径不安全"] });
i18n.load("en", {
  [descriptor.id]: ["Unsafe archive path: ", ["path"]],
  [unknownErrorMessage.id]: ["Unknown error"],
});
i18n.activate("zh-CN");

// 该测试只验证错误，不依赖传输阶段文案；提供编译后的最小词条避免回退警告。
for (const phase of [msg`准备中`, msg`失败`, msg`完成`, msg`已取消`]) {
  expect(phase.id).toBeTruthy();
  for (const locale of ["zh-CN", "en"])
    i18n.load(locale, { [phase.id]: ["status"] });
}

test("归一化 AppError 并保持协议结构", () => {
  expect(descriptor.id).toBeTruthy();
  expect(unknownErrorMessage.id).toBeTruthy();
  for (const payload of [custom, external]) {
    for (const input of [payload, JSON.stringify(payload)]) {
      const error = toIpcError(input);
      expect(error.payload).toStrictEqual(payload);
      expect(toIpcError(error)).toBe(error);
      expect(String(error).trim()).toBeTruthy();
      expect(!String(error).includes("[object Object]")).toBeTruthy();
    }
  }
  expect(String(retained)).toBe("压缩包路径不安全");
  i18n.activate("en");
  expect(describeError(retained)).toBe("Unsafe archive path: 目录/文件.txt");
  expect(retained.payload.message).toBe(custom.message);
  expect(describeError(external)).toBe("Permission denied");
});

test("传输状态保留错误协议并随语言切换", () => {
  // 任务错误经过传输状态保存后仍保留协议，既有任务也能随语言切换。
  for (const payload of [custom, external]) {
    useTransfersStore.getState().start(transferId, "SFTP test");
    useTransfersStore.getState().finish(transferId, "error", payload);
    const item = useTransfersStore.getState().transfers[0];
    expect(item.status).toBe("error");
    expect(item.error).toStrictEqual(payload);
    expect(describeError(item.error)).toBe(describeError(payload));
  }
  useTransfersStore.getState().setControlError(transferId, retained);
  expect(useTransfersStore.getState().transfers[0].controlError).toStrictEqual(
    custom,
  );
  i18n.activate("zh-CN");
  expect(
    describeError(useTransfersStore.getState().transfers[0].controlError),
  ).toBe("压缩包路径不安全");
  i18n.activate("en");
  expect(
    describeError(useTransfersStore.getState().transfers[0].controlError),
  ).toBe("Unsafe archive path: 目录/文件.txt");
  // 每个结束结果属于独立尝试；迟到的完成通知不能覆盖旧任务的终态。
  useTransfersStore.getState().start(transferId, "SFTP test");
  useTransfersStore
    .getState()
    .finish(transferId, "error", "historical transfer error");
  expect(useTransfersStore.getState().transfers[0].error?.code).toBe(
    "legacy:raw",
  );
  for (const status of ["success", "cancelled"] as const) {
    useTransfersStore.getState().start(transferId, "SFTP test");
    useTransfersStore.getState().setControlError(transferId, retained);
    useTransfersStore.getState().finish(transferId, status);
    expect(useTransfersStore.getState().transfers[0].error).toBe(undefined);
    expect(useTransfersStore.getState().transfers[0].controlError).toBe(
      undefined,
    );
  }
});

test("toIpcError 复制 payload 且不信任异常输入", () => {
  const mutable = structuredClone(custom);
  const copied = toIpcError(mutable);
  mutable.args.path = "changed";
  expect(copied.payload.args.path).toBe(custom.args.path);
  expect(toIpcError("ordinary error").payload.code).toBe("legacy:raw");
  expect(toIpcError(new Error("native failure")).payload.code).toBe(
    "frontend:error",
  );
  expect(toIpcError(new Error("native failure")).payload.message).toBe(
    "native failure",
  );

  for (const input of [
    null,
    undefined,
    42,
    "",
    "   ",
    {},
    [],
    { token: "secret-token" },
    { ...custom, kind: "invalid" },
    { ...custom, args: { invalid: 42 } },
    { ...custom, args: [] },
    { ...custom, code: "" },
    { ...custom, message: " " },
    { kind: "custom", code: custom.code, message: custom.message },
    Object.defineProperty({}, "kind", {
      get() {
        throw new Error("secret-token");
      },
    }),
  ]) {
    const error = toIpcError(input);
    expect(error.payload.code).toBe("frontend:unknown");
    expect(!String(error).includes("secret-token")).toBeTruthy();
    expect(String(error).trim()).toBeTruthy();
  }
  const malformed = JSON.stringify({ ...custom, args: [] });
  expect(toIpcError(malformed).payload.code).toBe("legacy:raw");
  expect(toIpcError(malformed).payload.message).toBe(malformed);
  expect(describeError({ ...custom, code: "future:code" })).toBe(
    custom.message,
  );
});

test("生成绑定与 IPC 边界保留完整错误", async () => {
  // 原生 IPC mock 仍经过自动生成的 commands 和统一 unwrap，验证真实调用路径。
  Object.defineProperty(globalThis, "window", {
    value: {},
    configurable: true,
  });
  try {
    // SFTP 错误经生成绑定与传输状态保存后，参数和分类不随语言切换改变。
    const sizeMessage = customErrorMessages["sftp:size_mismatch"];
    expect(sizeMessage.id).toBeTruthy();
    i18n.load("zh-CN", {
      [sizeMessage.id]: ["实际 ", ["actual"], "，预期 ", ["expected"]],
    });
    i18n.load("en", {
      [sizeMessage.id]: ["Actual ", ["actual"], ", expected ", ["expected"]],
    });
    const sizeError: AppError = {
      kind: "custom",
      code: "sftp:size_mismatch",
      message: "File size mismatch",
      args: { actual: "12", expected: "24", path: "目录/文件.bin" },
    };
    mockIPC((command, args) => {
      expect(command).toBe("sftp_download");
      expect((args as { sessionId?: string })?.sessionId).toBe("session");
      throw sizeError;
    });
    await expect(
      sftpDownload("session", "/remote", "/local", "sftp-test"),
    ).rejects.toSatisfy((error: unknown) => {
      expect(error).toBeInstanceOf(IpcError);
      const ipcError = error as IpcError;
      expect(ipcError.payload).toStrictEqual(sizeError);
      useTransfersStore.getState().start("sftp-test", "SFTP test");
      useTransfersStore.getState().finish("sftp-test", "error", error);
      const stored = useTransfersStore
        .getState()
        .transfers.find((item) => item.id === "sftp-test")?.error;
      expect(stored).toStrictEqual(sizeError);
      i18n.activate("zh-CN");
      expect(describeError(stored)).toBe("实际 12，预期 24");
      i18n.activate("en");
      expect(describeError(stored)).toBe("Actual 12, expected 24");
      expect(stored).toStrictEqual(sizeError);
      return true;
    });
    clearMocks();
    // 维护拒绝同样经过生成命令与公共解析层，切换语言不改写原始错误。
    for (const [code, chinese, english] of [
      [
        "app:maintenance_in_progress",
        "应用正在清理数据，请稍后重试",
        "Application data cleanup is in progress. Please try again later.",
      ],
      [
        "app:operations_busy",
        "当前操作尚未完成，请稍后重试清理数据",
        "An operation is still running. Please try cleaning up later.",
      ],
    ] as const) {
      const message = customErrorMessages[code];
      expect(message.id).toBeTruthy();
      i18n.load("zh-CN", { [message.id]: [chinese] });
      i18n.load("en", { [message.id]: [english] });
      const payload: AppError = {
        kind: "custom",
        code,
        message: "Safe diagnostic",
        args: {},
      };
      mockIPC(() => {
        throw payload;
      });
      await expect(appDataReset()).rejects.toSatisfy((error: unknown) => {
        expect(error).toBeInstanceOf(IpcError);
        const ipcError = error as IpcError;
        expect(ipcError.payload).toStrictEqual(payload);
        i18n.activate("zh-CN");
        expect(describeError(error)).toBe(chinese);
        i18n.activate("en");
        expect(describeError(error)).toBe(english);
        expect(ipcError.payload).toStrictEqual(payload);
        return true;
      });
      clearMocks();
    }
    for (const failure of [
      custom,
      external,
      JSON.stringify(custom),
      new Error("native failure"),
    ]) {
      mockIPC(() => {
        throw failure;
      });
      await expect(sftpList("session", "/remote")).rejects.toSatisfy(
        (error: unknown) => {
          expect(error).toBeInstanceOf(IpcError);
          expect((error as IpcError).payload).toStrictEqual(
            toIpcError(failure).payload,
          );
          return true;
        },
      );
      clearMocks();
    }
    // LAN 任务经实际生成绑定读取后保留完整错误，渲染语言变化不改写任务。
    const lanMessage = customErrorMessages["lan:transfer_incomplete"];
    expect(lanMessage.id).toBeTruthy();
    i18n.load("zh-CN", { [lanMessage.id]: ["局域网传输意外结束，请重试"] });
    i18n.load("en", {
      [lanMessage.id]: ["LAN transfer ended unexpectedly. Please try again."],
    });
    const lanError: AppError = {
      kind: "custom",
      code: "lan:transfer_incomplete",
      message: "LAN transfer worker ended before completion",
      args: { file: "目录/文件.bin" },
    };
    for (const payload of [lanError, external]) {
      const task: LanTransferTask = {
        id: "lan-task",
        direction: "upload",
        fileName: "文件.bin",
        ip: "127.0.0.1",
        status: "failed",
        transferred: 3,
        total: 10,
        startedAt: 0,
        updatedAt: 1,
        error: payload,
      };
      mockIPC((command) => {
        expect(command).toBe("lan_transfer_tasks");
        return [task];
      });
      const [received] = await lanTransferTasks();
      expect(received.error).toStrictEqual(payload);
      i18n.activate("zh-CN");
      expect(describeError(received.error)).toBe(
        payload.kind === "custom"
          ? "局域网传输意外结束，请重试"
          : payload.message,
      );
      i18n.activate("en");
      expect(describeError(received.error)).toBe(
        payload.kind === "custom"
          ? "LAN transfer ended unexpectedly. Please try again."
          : payload.message,
      );
      expect(received.error).toStrictEqual(payload);
    }
    clearMocks();
    // diagnosticsClear 走 voidCommand，后端失败必须抛出 IpcError 而非静默吞错。
    const logsLocked: AppError = {
      kind: "external",
      code: "logs:locked",
      message: "Another process owns the log directory",
      args: {},
    };
    const lockedMsg = backendExternalErrorMessages["logs:locked"];
    i18n.load("zh-CN", { [lockedMsg.id]: ["日志目录正被其他进程占用"] });
    i18n.load("en", {
      [lockedMsg.id]: ["Log folder is in use by another process"],
    });
    mockIPC((command) => {
      expect(command).toBe("diagnostics_clear");
      throw logsLocked;
    });
    await expect(diagnosticsClear()).rejects.toSatisfy((error: unknown) => {
      expect(error).toBeInstanceOf(IpcError);
      expect((error as IpcError).payload).toStrictEqual(logsLocked);
      i18n.activate("zh-CN");
      expect(describeError(error)).toBe("日志目录正被其他进程占用");
      i18n.activate("en");
      expect(describeError(error)).toBe(
        "Log folder is in use by another process",
      );
      return true;
    });
  } finally {
    clearMocks();
    Reflect.deleteProperty(globalThis, "window");
  }
});
