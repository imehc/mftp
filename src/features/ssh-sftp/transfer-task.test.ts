import { i18n } from "@lingui/core";
import { beforeEach, expect, test, vi } from "vitest";

import * as ipc from "~/lib/ipc";
import { useTransfersStore } from "~/store/transfers";

import { startSftpTransfer } from "./transfer-task";

vi.mock("~/lib/ipc", () => ({ sftpUpload: vi.fn(), sftpRename: vi.fn() }));
vi.mock("./queries", () => ({
  runSftpWrite: (_id: string, run: () => Promise<void>) => run(),
}));
vi.mock("./components/sftp/recent-paths", () => ({ markRecentPath: vi.fn() }));

beforeEach(() => {
  vi.resetAllMocks();
  i18n.loadAndActivate({ locale: "zh-CN", messages: {} });
  useTransfersStore.setState({ transfers: [] });
});

test("显式重试使用新执行 ID，旧进度和旧完成回调不能修改新任务", async () => {
  const error = {
    kind: "external",
    code: "ssh:timed_out",
    message: "timeout",
    args: {},
  };
  vi.mocked(ipc.sftpUpload)
    .mockRejectedValueOnce(error)
    .mockResolvedValue(undefined);
  await startSftpTransfer({
    kind: "upload",
    sessionId: "session",
    local: "/tmp/source",
    remote: "/tmp/target",
    label: "上传",
  });
  const previous = useTransfersStore.getState().transfers[0];
  expect(previous.status).toBe("error");
  await previous.retry!.run();
  const current = useTransfersStore.getState().transfers[0];
  expect(current.id).not.toBe(previous.id);
  useTransfersStore
    .getState()
    .updateProgressBatch([
      { id: previous.id, phase: "旧进度", transferred: 1, total: 2 },
    ]);
  useTransfersStore.getState().finish(previous.id, "error", error);
  expect(useTransfersStore.getState().transfers).toEqual([current]);
  expect(current.status).toBe("success");
});

test("后续改名失败重试时不重传成功文件或重复已确认的改名", async () => {
  vi.mocked(ipc.sftpUpload).mockResolvedValue(undefined);
  vi.mocked(ipc.sftpRename)
    .mockResolvedValueOnce(undefined)
    .mockRejectedValueOnce({
      kind: "external",
      code: "ssh:sftp",
      message: "rename rejected",
      args: {},
    })
    .mockResolvedValue(undefined);
  await startSftpTransfer({
    kind: "upload",
    sessionId: "session",
    local: "/tmp/source",
    remote: "/tmp/staging",
    label: "上传",
    afterUpload: [
      { from: "/tmp/old", to: "/tmp/backup" },
      { from: "/tmp/staging", to: "/tmp/old" },
    ],
  });
  const previous = useTransfersStore.getState().transfers[0];
  await previous.retry!.run();
  expect(ipc.sftpUpload).toHaveBeenCalledTimes(1);
  expect(ipc.sftpRename).toHaveBeenCalledTimes(3);
  expect(useTransfersStore.getState().transfers[0].status).toBe("success");
});
