import { useLingui } from "@lingui/react/macro";
import { isTauri } from "@tauri-apps/api/core";
import { useEffect, useRef } from "react";
import { toast } from "sonner";

import { describeError } from "~/lib/errors";
import { listenMusic } from "~/lib/events";
import { invalidateData } from "~/lib/query-client";

import { receiveDownloadEvent } from "./downloads/download-store";
import { receiveProgress, receiveSnapshot, refreshSession } from "./session";

export default function MusicRuntime() {
  const { t } = useLingui();
  const translateRef = useRef(t);

  useEffect(() => {
    translateRef.current = t;
  }, [t]);

  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    let stop: (() => void) | undefined;
    void listenMusic(
      receiveSnapshot,
      receiveProgress,
      () => {
        void invalidateData(["music"]);
        void invalidateData(["about", "usage"]);
      },
      (event) => {
        receiveDownloadEvent(event);
        if (event.status === "failed" && event.error) {
          toast.error(describeError(event.error, translateRef.current));
        }
        if (
          event.status === "completed" ||
          event.status === "failed" ||
          event.status === "cancelled"
        ) {
          void invalidateData(["music"]);
          void invalidateData(["about", "usage"]);
        }
      },
    )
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
