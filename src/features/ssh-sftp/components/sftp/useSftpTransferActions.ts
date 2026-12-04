import { useLingui } from "@lingui/react/macro";
import {
  open as openDialog,
  save as saveDialog,
} from "@tauri-apps/plugin-dialog";
import { toast } from "sonner";

import type { ConflictResolution } from "~/features/ssh-sftp/components/sftp/ConflictDialog";
import type { RsyncIntegration } from "~/features/ssh-sftp/components/sftp/rsync-contract";
import {
  type ConflictState,
  joinLocalPath,
  joinPath,
  type LoadingAction,
  nextTransferId,
  type PromptState,
  validPlainName,
} from "~/features/ssh-sftp/components/sftp/SftpPanel.utils";
import { startSftpTransfer } from "~/features/ssh-sftp/transfer-task";
import { describeError } from "~/lib/errors";
import { baseName } from "~/lib/files";
import * as ipc from "~/lib/ipc";
import { useSettingsStore } from "~/store/settings";
import type { SftpEntry } from "~/types";

interface UseSftpTransferActionsOptions {
  sessionId: string;
  cwd: string | null;
  load: (path: string, action?: LoadingAction) => Promise<void>;
  setPrompt: (value: PromptState) => void;
  setConflict: (value: ConflictState) => void;
  rsync: RsyncIntegration;
}

interface UploadDirOptions {
  displayName?: string;
  afterUpload?: { from: string; to: string }[];
}

export function useSftpTransferActions({
  sessionId,
  cwd,
  setPrompt,
  setConflict,
  rsync,
}: UseSftpTransferActionsOptions) {
  const { t } = useLingui();
  const directoryTransferMode = useSettingsStore(
    (state) => state.directoryTransferMode,
  );
  const rsyncUnsupported = t`当前平台不支持 rsync，请选择压缩包或直连。`;

  function rsyncReady(): boolean {
    if (rsync.supported) return true;
    toast.error(rsyncUnsupported);
    return false;
  }

  async function onUpload() {
    if (!cwd) return;
    const selected = await openDialog({
      multiple: false,
      directory: false,
      title: t`选择上传文件`,
    });
    if (typeof selected !== "string") return;
    const name = baseName(selected);
    const remote = joinPath(cwd, name);
    await startSftpTransfer({
      kind: "upload",
      sessionId,
      local: selected,
      remote,
      label: t`上传 ${name}`,
    });
  }

  async function onDownload(entry: SftpEntry) {
    if (entry.isDir) return onDownloadDir(entry);
    const dest = await saveDialog({
      defaultPath: entry.name,
      title: t`保存到`,
    });
    if (typeof dest !== "string") return;
    const entryName = entry.name;
    await startSftpTransfer({
      kind: "download",
      sessionId,
      local: dest,
      remote: entry.path,
      label: t`下载 ${entryName}`,
    });
  }

  async function onDownloadDir(entry: SftpEntry) {
    if (directoryTransferMode === "rsync") {
      if (!rsyncReady()) return;
      const parent = await openDialog({
        multiple: false,
        directory: true,
        title: t`选择保存位置`,
      });
      if (typeof parent !== "string") return;
      await rsync.startPreview({
        direction: "download",
        localDir: joinLocalPath(parent, entry.name),
        remoteDir: entry.path,
        displayName: entry.name,
      });
      return;
    }
    setPrompt({
      kind: "downloadDir",
      entry,
      initialName: entry.name,
    });
  }

  async function downloadDirWithName(entry: SftpEntry, folderName: string) {
    if (directoryTransferMode === "rsync") return;
    const trimmedName = folderName.trim();
    if (!validPlainName(trimmedName)) {
      toast.error(t`名称不能为空，且不能包含斜杠`);
      return;
    }
    setPrompt(null);
    const parent = await openDialog({
      multiple: false,
      directory: true,
      title: t`选择保存位置`,
    });
    if (typeof parent !== "string") return;
    const dest = joinLocalPath(parent, trimmedName);
    const entryName = entry.name;
    await startSftpTransfer({
      kind: "download-directory",
      sessionId,
      local: dest,
      remote: entry.path,
      name: entry.name,
      mode: directoryTransferMode,
      label: t`下载 ${entryName}`,
    });
  }

  async function onUploadDir() {
    if (!cwd) return;
    if (directoryTransferMode === "rsync" && !rsyncReady()) return;
    const selected = await openDialog({
      multiple: false,
      directory: true,
      title: t`选择上传文件夹`,
    });
    if (typeof selected !== "string") return;
    const name = baseName(selected);
    if (directoryTransferMode === "rsync") {
      await rsync.startPreview({
        direction: "upload",
        localDir: selected,
        remoteDir: joinPath(cwd, name),
        displayName: name,
      });
      return;
    }
    await prepareUploadDir(selected, name);
  }

  async function prepareUploadDir(localDir: string, defaultName: string) {
    if (!cwd) return;
    try {
      const exists = await ipc.sftpExists(
        sessionId,
        joinPath(cwd, defaultName),
      );
      if (exists) {
        showUploadConflict(localDir, defaultName);
        return;
      }
      setPrompt({
        kind: "uploadDir",
        localDir,
        initialName: defaultName,
      });
    } catch (e) {
      toast.error(describeError(e, t));
    }
  }

  async function uploadDirWithPromptName(localDir: string, remoteName: string) {
    if (!validPlainName(remoteName)) {
      toast.error(t`名称不能为空，且不能包含斜杠`);
      return;
    }
    setPrompt(null);
    await uploadDirWithName(localDir, remoteName.trim());
  }

  function showUploadConflict(
    localDir: string,
    remoteName: string,
    initialIncomingName?: string,
    initialExistingName?: string,
  ) {
    setConflict({
      name: remoteName,
      incomingLabel: t`上传的文件夹`,
      initialIncomingName,
      initialExistingName,
      run: async (resolution) => {
        await resolveUploadConflict(localDir, remoteName, resolution);
      },
    });
  }

  async function resolveUploadConflict(
    localDir: string,
    remoteName: string,
    { incomingName, existingName }: ConflictResolution,
  ) {
    if (!cwd) return;
    const targetDir = cwd;
    if (existingName === remoteName) {
      await uploadDirWithName(localDir, incomingName);
      return;
    }
    const existingTargetTaken = await ipc.sftpExists(
      sessionId,
      joinPath(targetDir, existingName),
    );
    if (existingTargetTaken) {
      toast.error(t`远端已存在 “${existingName}”，请重新命名`);
      showUploadConflict(localDir, remoteName, incomingName, existingName);
      return;
    }
    if (incomingName !== remoteName) {
      await uploadDirWithName(localDir, incomingName, {
        afterUpload: [
          {
            from: joinPath(targetDir, remoteName),
            to: joinPath(targetDir, existingName),
          },
        ],
      });
      return;
    }
    const stagingName = pickStagingName(remoteName);
    await uploadDirWithName(localDir, stagingName, {
      displayName: remoteName,
      afterUpload: [
        {
          from: joinPath(targetDir, remoteName),
          to: joinPath(targetDir, existingName),
        },
        {
          from: joinPath(targetDir, stagingName),
          to: joinPath(targetDir, remoteName),
        },
      ],
    });
  }

  function pickStagingName(remoteName: string): string {
    const suffix = nextTransferId().slice(0, 8);
    return `.${remoteName}.mftp-uploading-${suffix}`;
  }

  async function uploadDirWithName(
    localDir: string,
    remoteName: string,
    options?: UploadDirOptions,
  ) {
    if (!cwd) return;
    try {
      const exists = await ipc.sftpExists(sessionId, joinPath(cwd, remoteName));
      if (exists) {
        showUploadConflict(localDir, remoteName);
        return;
      }
    } catch (e) {
      toast.error(describeError(e, t));
      return;
    }
    await runUploadDir(localDir, remoteName, options);
  }

  async function runUploadDir(
    localDir: string,
    remoteName: string,
    options?: UploadDirOptions,
  ) {
    if (!cwd || directoryTransferMode === "rsync") return;
    const name = options?.displayName ?? remoteName;
    await startSftpTransfer({
      kind: "upload-directory",
      sessionId,
      local: localDir,
      remote: cwd,
      name: remoteName,
      mode: directoryTransferMode,
      label: t`上传 ${name}`,
      afterUpload: options?.afterUpload,
    });
  }

  return {
    onUpload,
    onDownload,
    onUploadDir,
    downloadDirWithName,
    uploadDirWithPromptName,
  };
}
