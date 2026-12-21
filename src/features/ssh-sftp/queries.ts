import type { Query } from "@tanstack/react-query";

import { sftpInfo, sftpList } from "~/lib/ipc";
import { ipcQuery, queryClient } from "~/lib/query-client";
import { refreshQueries } from "~/lib/query-invalidation";

function normalizeRemotePath(path: string): string {
  if (!path) return "/";
  const normalized = path.replace(/\/+/g, "/").replace(/\/+$/, "");
  return normalized || "/";
}

export const sshQueryKey = (sessionId: string) => ["ssh", sessionId] as const;

export function directoryQuery(sessionId: string, path: string) {
  const normalized = normalizeRemotePath(path);
  return {
    ...ipcQuery([...sshQueryKey(sessionId), "directory", normalized], () =>
      sftpList(sessionId, normalized),
    ),
    staleTime: 0,
  };
}

export function isSessionDirectoryQuery(
  query: Query,
  sessionId: string,
  path: string,
): boolean {
  return (
    query.queryKey[0] === "ssh" &&
    query.queryKey[1] === sessionId &&
    query.queryKey[2] === "directory" &&
    query.queryKey[3] === normalizeRemotePath(path)
  );
}

export const fileInfoQuery = (sessionId: string, path: string) =>
  ipcQuery([...sshQueryKey(sessionId), "stat", normalizeRemotePath(path)], () =>
    sftpInfo(sessionId, path),
  );

export function forgetSessionQueries(sessionId: string) {
  queryClient.removeQueries({ queryKey: sshQueryKey(sessionId) });
}

interface SftpWriteOptions {
  /** 远端写入成功且刷新尚未完成前执行，用于立即收敛任务状态而不被列表读取阻塞。 */
  onAfterWrite?: () => void;
  /** 写入成功后等待可见目录/属性刷新完成再返回（失败或取消仍后台刷新，不阻塞报错）。 */
  awaitRefresh?: boolean;
}

/** 写入和部分失败都可能改变源、目标及子目录；使本会话的文件投影重新读取。 */
export async function runSftpWrite<T>(
  sessionId: string,
  action: () => Promise<T>,
  options?: SftpWriteOptions,
) {
  let succeeded = false;
  try {
    const result = await action();
    succeeded = true;
    options?.onAfterWrite?.();
    return result;
  } finally {
    const filters = {
      predicate: (query: Query) =>
        query.queryKey[0] === "ssh" &&
        query.queryKey[1] === sessionId &&
        ["directory", "stat"].includes(String(query.queryKey[2])),
    };
    await queryClient.cancelQueries(filters);
    const refreshed = refreshQueries(queryClient, filters);
    if (succeeded && options?.awaitRefresh) await refreshed;
    else void refreshed.catch(() => undefined);
  }
}
