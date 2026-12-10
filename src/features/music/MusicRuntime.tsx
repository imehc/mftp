import { isTauri } from "@tauri-apps/api/core";
import { useEffect } from "react";

import { listenMusic } from "~/lib/events";
import { invalidateData } from "~/lib/query-client";

import { receiveProgress, receiveSnapshot, refreshSession } from "./session";

export default function MusicRuntime() {
  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    let stop: (() => void) | undefined;
    void listenMusic(receiveSnapshot, receiveProgress, () => {
      void invalidateData(["music"]);
    })
      .then(async (unlisten) => {
        if (disposed) {
          unlisten();
          return;
        }
        stop = unlisten;
        await refreshSession();
      })
      .catch(() => {
        /* 页面读取仍能展示错误并重试建立会话。 */
      });

    const onVisible = () => {
      if (document.visibilityState === "visible")
        void refreshSession().catch(() => {});
    };

    document.addEventListener("visibilitychange", onVisible);
    return () => {
      disposed = true;
      stop?.();
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  return null;
}
