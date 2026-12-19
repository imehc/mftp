import { useLingui } from "@lingui/react/macro";
import { ListFilter } from "lucide-react";

import type { MusicDownloadsSnapshot, MusicTrack } from "~/bindings";
import { SearchInput } from "~/components/workbench";

import {
  resolveTrackCreator,
  resolveTrackTitle,
} from "../downloads/download-store";

export function filterLocalTracks(
  tracks: MusicTrack[],
  raw: string,
  downloads?: MusicDownloadsSnapshot,
): MusicTrack[] {
  const query = raw.trim().toLowerCase();
  if (!query) return tracks;
  return tracks.filter((track) => {
    const displayName = resolveTrackTitle(track, downloads).toLowerCase();
    const displayCreator = resolveTrackCreator(track, downloads).toLowerCase();
    return (
      displayName.includes(query) ||
      displayCreator.includes(query) ||
      track.title.toLowerCase().includes(query) ||
      track.creator.toLowerCase().includes(query)
    );
  });
}

export default function LocalTrackFilter({
  value,
  onChange,
}: {
  value: string;
  onChange: (next: string) => void;
}) {
  const { t } = useLingui();
  return (
    <div className="w-full min-w-0 md:w-52 lg:w-60">
      <SearchInput
        leading={<ListFilter aria-hidden className="size-3.5" />}
        value={value}
        maxLength={100}
        onValueChange={onChange}
        clearLabel={t({ message: "清除筛选" })}
        placeholder={t({
          message: "筛选当前列表",
          comment: "在本地音乐列表内按歌名或作者筛选的输入提示",
        })}
        aria-label={t({
          message: "筛选当前列表",
          comment: "在本地音乐列表内按歌名或作者筛选的输入提示",
        })}
      />
    </div>
  );
}
