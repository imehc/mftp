import { useEffect, useState } from "react";

import { musicDownloadArtwork } from "~/lib/ipc";

interface CacheEntry {
  revision: number;
  dataUrl: string | null;
}

const MAX_CACHE_SIZE = 120;
const artworkCache = new Map<string, CacheEntry>();
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

/** 清理单首或全部自定义封面内存缓存（不进入 TanStack Query 缓存）。 */
export function invalidateCustomArtwork(key?: string) {
  if (key) artworkCache.delete(key);
  else artworkCache.clear();
  notify();
}

function writeCache(key: string, entry: CacheEntry) {
  if (artworkCache.size >= MAX_CACHE_SIZE && !artworkCache.has(key)) {
    const oldest = artworkCache.keys().next().value;
    if (oldest) artworkCache.delete(oldest);
  }
  artworkCache.set(key, entry);
}

/** 按曲目 key 与更新代次加载已下载曲目的本地自定义封面，隔离原始图片字节不进入 Query 缓存。 */
export function useCustomArtwork(
  trackKey: string | undefined,
  hasCustomArtwork: boolean,
  revision: number,
): string | null {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const onChange = () => setTick((v) => v + 1);
    listeners.add(onChange);
    return () => {
      listeners.delete(onChange);
    };
  }, []);

  const cached =
    trackKey && hasCustomArtwork ? artworkCache.get(trackKey) : undefined;
  const hit =
    cached && cached.revision === revision ? cached.dataUrl : undefined;

  useEffect(() => {
    if (!trackKey || !hasCustomArtwork || hit !== undefined) return;
    let cancelled = false;
    void musicDownloadArtwork(trackKey)
      .then((dataUrl) => {
        if (cancelled) return;
        writeCache(trackKey, { revision, dataUrl });
        notify();
      })
      .catch(() => {
        if (cancelled) return;
        writeCache(trackKey, { revision, dataUrl: null });
        notify();
      });
    return () => {
      cancelled = true;
    };
  }, [trackKey, hasCustomArtwork, revision, hit, tick]);

  return hit ?? null;
}
