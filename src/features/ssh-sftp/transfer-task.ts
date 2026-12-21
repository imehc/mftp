import type { DirectoryTransferMode } from "~/bindings";
import { hasCustomCode } from "~/lib/errors";
import * as ipc from "~/lib/ipc";
import { useTransfersStore } from "~/store/transfers";

import { markRecentPath } from "./components/sftp/recent-paths";
import {
  joinPath,
  nextTransferId,
  normalizeRemotePath,
} from "./components/sftp/SftpPanel.utils";
import { runSftpWrite } from "./queries";

type FileRequest = {
  kind: "upload" | "download";
  local: string;
  remote: string;
};

type DirectoryRequest = {
  kind: "upload-directory" | "download-directory";
  local: string;
  remote: string;
  name: string;
  mode: DirectoryTransferMode;
};

type Rename = { from: string; to: string };

export type SftpTransferRequest = (FileRequest | DirectoryRequest) & {
  sessionId: string;
  label: string;
  afterUpload?: Rename[];
};

function finalUploadPath(request: SftpTransferRequest): string {
  let path = normalizeRemotePath(
    request.kind === "upload-directory"
      ? joinPath(request.remote, request.name)
      : request.remote,
  );
  for (const rename of request.afterUpload ?? []) {
    if (normalizeRemotePath(rename.from) === path) {
      path = normalizeRemotePath(rename.to);
    }
  }
  return path;
}

/** 任务独立于页面。每次显式重试使用新执行 ID，已完成的后续改名不重复执行。 */
export async function startSftpTransfer(
  request: SftpTransferRequest,
): Promise<void> {
  const upload =
    request.kind === "upload" || request.kind === "upload-directory";
  let uploaded = false;
  let renamed = 0;
  let active = false;

  const run = async (previousId?: string): Promise<void> => {
    if (active) return;
    active = true;
    const id = nextTransferId();
    const store = useTransfersStore.getState();
    store.start(id, request.label, {
      kind: upload ? "upload" : "download",
      retry: { kind: "sftp-action", run: () => run(id) },
    });
    if (previousId) store.dismiss(previousId);
    try {
      if (upload) {
        await runSftpWrite(
          request.sessionId,
          async () => {
            if (!uploaded) {
              await execute(request, id);
              uploaded = true;
            }
            for (; renamed < (request.afterUpload?.length ?? 0); renamed += 1) {
              const rename = request.afterUpload![renamed];
              // 收尾改名没有对应的传输 worker，不能假装仍可暂停或取消。
              useTransfersStore.setState((state) => ({
                transfers: state.transfers.map((item) =>
                  item.id === id
                    ? { ...item, pausable: false, cancellable: false }
                    : item,
                ),
              }));
              await ipc.sftpRename(request.sessionId, rename.from, rename.to);
            }
          },
          {
            onAfterWrite: () => store.finish(id, "success"),
            awaitRefresh: true,
          },
        );
        // 等可见目录刷新完成后再高亮：高亮窗口必须落在新行已经出现之后。
        markRecentPath(finalUploadPath(request));
      } else {
        await execute(request, id);
        store.finish(id, "success");
      }
    } catch (error) {
      store.finish(
        id,
        hasCustomCode(error, "sftp:transfer_cancelled") ? "cancelled" : "error",
        error,
      );
    } finally {
      active = false;
    }
  };

  await run();
}

function execute(request: SftpTransferRequest, id: string): Promise<void> {
  switch (request.kind) {
    case "upload":
      return ipc.sftpUpload(
        request.sessionId,
        request.local,
        request.remote,
        id,
      );
    case "download":
      return ipc.sftpDownload(
        request.sessionId,
        request.remote,
        request.local,
        id,
      );
    case "upload-directory":
      return ipc.sftpUploadDir(
        request.sessionId,
        request.local,
        request.remote,
        request.name,
        request.mode,
        id,
      );
    case "download-directory":
      return ipc.sftpDownloadDir(
        request.sessionId,
        request.remote,
        request.local,
        request.mode,
        id,
      );
  }
}
