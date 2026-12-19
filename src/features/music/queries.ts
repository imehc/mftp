import { infiniteQueryOptions } from "@tanstack/react-query";

import { toIpcError } from "~/lib/errors";
import {
  musicDownloads,
  musicLibrary,
  musicLyricsGet,
  musicParts,
  musicRecommendations,
  musicSearch,
} from "~/lib/ipc";
import { ipcQuery, queryClient } from "~/lib/query-client";
import { refreshQueries } from "~/lib/query-invalidation";

export const libraryQuery = () => ipcQuery(["music", "library"], musicLibrary);
export const downloadsQuery = () =>
  ipcQuery(["music", "downloads"], musicDownloads);
export const lyricsQuery = (trackKey: string) => ({
  ...ipcQuery(["music", "lyrics", trackKey], () => musicLyricsGet(trackKey)),
  enabled: trackKey.length > 0,
});

/** 仅刷新指定曲目的歌词查询，避免连带重拉推荐、搜索与歌单。 */
export function invalidateLyrics(trackKey: string) {
  return refreshQueries(queryClient, {
    queryKey: ["music", "lyrics", trackKey],
    exact: true,
  });
}

export const recommendationsQuery = (videoId: string | null) =>
  ipcQuery(["music", "recommendations", "bilibili", videoId], () =>
    musicRecommendations(videoId),
  );
export const partsQuery = (videoId: string) =>
  ipcQuery(["music", "parts", "bilibili", videoId], () => musicParts(videoId));
export const searchQuery = (keyword: string) =>
  infiniteQueryOptions({
    queryKey: ["music", "search", "bilibili", keyword],
    initialPageParam: 1,
    queryFn: async ({ pageParam }) => {
      try {
        return await musicSearch(keyword, pageParam);
      } catch (error) {
        throw toIpcError(error);
      }
    },
    getNextPageParam: (page) => (page.hasMore ? page.page + 1 : undefined),
    enabled: keyword.trim().length > 0,
  });
