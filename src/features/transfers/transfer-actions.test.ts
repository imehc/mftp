import { i18n } from "@lingui/core";
import { beforeEach, expect, test, vi } from "vitest";

import type { TransferControlSnapshot } from "~/bindings";
import * as ipc from "~/lib/ipc";
import { useTransfersStore } from "~/store/transfers";

import { createTransferActions } from "./transfer-actions";

vi.mock("~/lib/ipc", () => ({
  sftpCancelTransfer: vi.fn(),
  sftpPauseTransfer: vi.fn(),
  sftpResumeTransfer: vi.fn(),
}));
vi.mock("./retry", () => ({ runTransferRetry: vi.fn() }));

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(ipc.sftpPauseTransfer).mockImplementation(async (id) => ({
    id,
    revision: 1,
    paused: true,
    pausable: true,
    cancelling: false,
    error: null,
  }));
  vi.mocked(ipc.sftpResumeTransfer).mockImplementation(async (id) => ({
    id,
    revision: 2,
    paused: false,
    pausable: true,
    cancelling: false,
    error: null,
  }));
  i18n.loadAndActivate({ locale: "zh-CN", messages: {} });
  useTransfersStore.setState({
    transfers: [],
    runtimeError: undefined,
  });
});

test("SFTP 取消等待实际结束事件，不提前宣告完成", async () => {
  useTransfersStore.getState().start("sftp", "test");
  await createTransferActions().cancelTransfer(
    useTransfersStore.getState().transfers[0],
  );
  expect(ipc.sftpCancelTransfer).toHaveBeenCalledWith("sftp");
  expect(useTransfersStore.getState().transfers[0].status).toBe("running");
  expect(useTransfersStore.getState().transfers[0].cancelling).toBe(true);
});

test("操作失败恢复待处理状态并保留完整错误", async () => {
  const error = {
    kind: "external" as const,
    code: "io:operation",
    message: "Unavailable",
    args: {},
  };
  vi.mocked(ipc.sftpCancelTransfer).mockRejectedValue(error);
  useTransfersStore.getState().start("sftp", "test");
  const originalPhase = useTransfersStore.getState().transfers[0].phase;
  await createTransferActions().cancelTransfer(
    useTransfersStore.getState().transfers[0],
  );
  expect(useTransfersStore.getState().transfers[0].cancelling).toBe(false);
  expect(useTransfersStore.getState().transfers[0].phase).toBe(originalPhase);
  expect(useTransfersStore.getState().transfers[0].controlError).toEqual(error);
});

test("两个面板用旧快照重复暂停只发起一次请求", async () => {
  let finish!: () => void;
  vi.mocked(ipc.sftpPauseTransfer).mockImplementation(
    () =>
      new Promise<TransferControlSnapshot>((resolve) => {
        finish = () =>
          resolve({
            id: "sftp",
            revision: 1,
            paused: true,
            pausable: true,
            cancelling: false,
            error: null,
          });
      }),
  );
  useTransfersStore.getState().start("sftp", "test");
  const snapshot = useTransfersStore.getState().transfers[0];
  const first = createTransferActions().togglePause(snapshot);
  await createTransferActions().togglePause(snapshot);
  expect(ipc.sftpPauseTransfer).toHaveBeenCalledTimes(1);
  finish();
  await first;
  expect(useTransfersStore.getState().transfers[0].paused).toBe(true);
  expect(useTransfersStore.getState().transfers[0].controlPending).toBe(false);
});

test("已从列表移除的旧任务不能再次触发操作", async () => {
  useTransfersStore.getState().start("sftp", "test");
  const snapshot = useTransfersStore.getState().transfers[0];
  useTransfersStore.getState().dismiss("sftp");
  await createTransferActions().cancelTransfer(snapshot);
  expect(ipc.sftpCancelTransfer).not.toHaveBeenCalled();
});

test("SFTP 暂停任务恢复后继续运行并释放控制状态", async () => {
  useTransfersStore.getState().start("sftp", "下载文件");
  useTransfersStore.getState().setPaused("sftp", true);
  await createTransferActions().togglePause(
    useTransfersStore.getState().transfers[0],
  );
  expect(ipc.sftpResumeTransfer).toHaveBeenCalledWith("sftp");
  expect(ipc.sftpPauseTransfer).not.toHaveBeenCalled();
  expect(useTransfersStore.getState().transfers[0]).toMatchObject({
    status: "running",
    paused: false,
    controlPending: false,
  });
});
