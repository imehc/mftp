import { useEffect, useState } from "react";

import {
  type CheckpointSummary,
  listCheckpointSummaries,
} from "../engine/storage/checkpoint-storage";

/** 读取本地未完成小游戏存档摘要，页面重新聚焦时同步刷新。 */
export function useGameCheckpoints(): CheckpointSummary[] {
  const [summaries, setSummaries] = useState<CheckpointSummary[]>([]);

  useEffect(() => {
    if (typeof indexedDB === "undefined") return;
    let cancelled = false;

    const refresh = () => {
      void listCheckpointSummaries().then((next) => {
        if (!cancelled) setSummaries(next);
      });
    };

    refresh();

    const onVisible = () => {
      if (!document.hidden) refresh();
    };

    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  return summaries;
}
