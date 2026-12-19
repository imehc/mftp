import type {
  MusicDownloadsSnapshot,
  MusicLibrary,
  MusicTrack,
} from "~/bindings";

/** 刷新失败时优先保留原榜单，首次加载失败时复用已读取的曲目。 */
export function discoveryTracks(
  popular: MusicTrack[] | undefined,
  related: MusicTrack[] | undefined,
  downloads: MusicDownloadsSnapshot | undefined,
  library: MusicLibrary | undefined,
) {
  if (popular?.length) return { source: "popular", tracks: popular } as const;
  if (related?.length) return { source: "related", tracks: related } as const;
  const tracks = [
    ...(downloads?.downloads.map((item) => item.track) ?? []),
    ...(library?.favorites ?? []),
    ...(library?.history.map((item) => item.track) ?? []),
    ...(library?.playlists.flatMap((list) => list.tracks) ?? []),
  ];
  return { source: "library", tracks } as const;
}
