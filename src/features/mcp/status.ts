import { useQuery } from "@tanstack/react-query";
import { isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

import { MCP_STATUS } from "~/lib/events";
import { mcpStatus } from "~/lib/ipc";
import { isDesktopPlatform } from "~/lib/platform";
import { ipcQuery, queryClient } from "~/lib/query-client";

export const MCP_STATUS_QUERY_KEY = ["mcp", "status"] as const;

export const mcpStatusQuery = () => ({
  ...ipcQuery(MCP_STATUS_QUERY_KEY, mcpStatus),
  staleTime: 0,
});

/** 应用壳与设置页共享同一份轻量服务状态，不轮询整份 MCP 设置。 */
export function useMcpServiceStatus() {
  return useQuery(mcpStatusQuery());
}

export function refreshMcpStatus() {
  return queryClient.invalidateQueries({ queryKey: MCP_STATUS_QUERY_KEY });
}

/** 仅桌面端安装事件桥接；移动端不请求也不展示 MCP 状态。 */
export function installMcpStatusRuntime() {
  if (!isDesktopPlatform() || !isTauri()) return () => {};
  let disposed = false;
  let stop: (() => void) | undefined;
  void listen(MCP_STATUS, () => {
    if (!disposed) void refreshMcpStatus();
  })
    .then((unlisten) => {
      if (disposed) unlisten();
      else stop = unlisten;
    })
    .catch(() => undefined);

  const onFocus = () => void refreshMcpStatus();

  const onVisibility = () => {
    if (document.visibilityState === "visible") void refreshMcpStatus();
  };

  window.addEventListener("focus", onFocus);
  document.addEventListener("visibilitychange", onVisibility);

  return () => {
    disposed = true;
    stop?.();
    window.removeEventListener("focus", onFocus);
    document.removeEventListener("visibilitychange", onVisibility);
  };
}
