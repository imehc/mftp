import { useQuery } from "@tanstack/react-query";
import { isTauri } from "@tauri-apps/api/core";

import { lanTransferStatus } from "~/lib/ipc";
import { isDesktopPlatform } from "~/lib/platform";
import { ipcQuery, queryClient } from "~/lib/query-client";

export const LAN_STATUS_QUERY_KEY = ["lan", "status"] as const;

/** 只缓存运行态，避免把含确认码的完整状态写入查询缓存。 */
export const lanStatusQuery = () => ({
  ...ipcQuery(LAN_STATUS_QUERY_KEY, async () => {
    const status = await lanTransferStatus();
    return { running: status.running };
  }),
  staleTime: 0,
});

export function useLanServiceStatus() {
  return useQuery({
    ...lanStatusQuery(),
    enabled: isDesktopPlatform() && isTauri(),
  });
}

export function refreshLanStatus() {
  return queryClient.invalidateQueries({ queryKey: LAN_STATUS_QUERY_KEY });
}

/** 桌面端运行期桥接：窗口聚焦与重新可见时补读运行状态。 */
export function installLanStatusRuntime() {
  if (!isDesktopPlatform() || !isTauri()) return () => {};
  const onFocus = () => void refreshLanStatus();

  const onVisibility = () => {
    if (document.visibilityState === "visible") void refreshLanStatus();
  };

  window.addEventListener("focus", onFocus);
  document.addEventListener("visibilitychange", onVisibility);

  return () => {
    window.removeEventListener("focus", onFocus);
    document.removeEventListener("visibilitychange", onVisibility);
  };
}
