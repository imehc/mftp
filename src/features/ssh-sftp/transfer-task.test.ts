import { i18n } from "@lingui/core";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import * as ipc from "~/lib/ipc";
import { ipcQuery, queryClient } from "~/lib/query-client";
import { useTransfersStore } from "~/store/transfers";

import { markRecentPath } from "./components/sftp/recent-paths";
import { directoryQuery, isSessionDirectoryQuery } from "./queries";
import { startSftpTransfer } from "./transfer-task";

vi.mock("~/lib/ipc", () => ({
  sftpUpload: vi.fn(),
  sftpUploadDir: vi.fn(),
  sftpRename: vi.fn(),
}));
vi.mock("./components/sftp/recent-paths", () => ({ markRecentPath: vi.fn() }));

beforeEach(() => {
  vi.resetAllMocks();
  i18n.loadAndActivate({ locale: "zh-CN", messages: {} });
  useTransfersStore.setState({ transfers: [] });
  queryClient.clear();
});

afterEach(() => {
  queryClient.clear();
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

test("上传成功后先收敛任务状态并等目录刷新完成再高亮，临时改名高亮最终路径", async () => {
  vi.mocked(ipc.sftpUploadDir).mockResolvedValue(undefined);
  vi.mocked(ipc.sftpRename).mockResolvedValue(undefined);
  const key = directoryQuery("session", "/srv").queryKey;
  queryClient.setQueryData(key, []);

  let finishRefresh!: () => void;
  let invalidations = 0;
  const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
    if (
      event.type === "updated" &&
      event.action.type === "invalidate" &&
      isSessionDirectoryQuery(event.query, "session", "/srv")
    ) {
      invalidations += 1;
      void queryClient.query(
        ipcQuery(
          key,
          () =>
            new Promise<unknown[]>((resolve) => {
              finishRefresh = () => resolve([]);
            }),
        ),
      );
    }
  });

  try {
    const task = startSftpTransfer({
      kind: "upload-directory",
      sessionId: "session",
      local: "/local/project",
      remote: "/srv",
      name: ".project.mftp-uploading-12345678",
      mode: "direct",
      label: "project",
      afterUpload: [
        { from: "/srv/project", to: "/srv/project-old" },
        { from: "/srv/.project.mftp-uploading-12345678", to: "/srv/project" },
      ],
    });

    await vi.waitFor(() => {
      expect(finishRefresh).toBeTypeOf("function");
    });
    expect(invalidations).toBe(1);
    expect(useTransfersStore.getState().transfers[0]?.status).toBe("success");
    expect(markRecentPath).not.toHaveBeenCalled();

    finishRefresh();
    await task;
    expect(markRecentPath).toHaveBeenCalledWith("/srv/project");
  } finally {
    unsubscribe();
  }
});
