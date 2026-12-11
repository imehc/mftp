import { Trans, useLingui } from "@lingui/react/macro";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Headphones, ListChecks, Play, RefreshCw } from "lucide-react";

import AppPageLayout from "~/components/AppPageLayout";
import ScrollLoadTrigger from "~/components/ScrollLoadTrigger";
import { Button } from "~/components/ui/button";
import { Spinner } from "~/components/ui/spinner";

import { extractBilibiliVideoId } from "./bilibili-link";
import DownloadsPanel from "./DownloadsPanel";
import LibraryPanel from "./LibraryPanel";
import MusicHighlights from "./MusicHighlights";
import MusicNavigation from "./MusicNavigation";
import { MusicEmpty, MusicError } from "./MusicNotice";
import MusicSearch from "./MusicSearch";
import {
  downloadsQuery,
  libraryQuery,
  partsQuery,
  recommendationsQuery,
  searchQuery,
} from "./queries";
import {
  enqueueMusic,
  trackKey,
  uniqueTracks,
  useMusicSession,
} from "./session";
import TrackList from "./TrackList";
import { useMusicActions } from "./use-music-actions";
import { useMusicBatch } from "./use-music-batch";
import { useTrackSelection } from "./use-track-selection";
import { useMusicViewStore } from "./view-state";

export default function MusicPage() {
  const { t } = useLingui();
  const section = useMusicViewStore((state) => state.section);
  const keyword = useMusicViewStore((state) => state.keyword);
  const searchInput = useMusicViewStore((state) => state.searchInput);
  const setSection = useMusicViewStore((state) => state.setSection);
  const setKeyword = useMusicViewStore((state) => state.setKeyword);
  const setSearchInput = useMusicViewStore((state) => state.setSearchInput);
  const snapshot = useMusicSession((state) => state.snapshot);
  const current = snapshot.queue.find(
    (entry) => entry.id === snapshot.currentId,
  )?.track;
  const library = useQuery(libraryQuery());
  const downloads = useQuery(downloadsQuery());
  const directVideoId = keyword ? extractBilibiliVideoId(keyword) : null;
  const discovery = !keyword && section === "discover";
  const recommended = useQuery({
    ...recommendationsQuery(null),
    enabled: discovery,
  });
  const related = useQuery({
    ...recommendationsQuery(current?.videoId ?? null),
    enabled: discovery && !!current,
  });
  const search = useInfiniteQuery({
    ...searchQuery(keyword),
    enabled: !!keyword && !directVideoId,
  });
  const directParts = useQuery({
    ...partsQuery(directVideoId ?? ""),
    enabled: !!directVideoId,
  });
  const actions = useMusicActions();
  const tracks = uniqueTracks(
    directVideoId
      ? (directParts.data ?? [])
      : keyword
        ? (search.data?.pages.flatMap((page) => page.tracks) ?? [])
        : (recommended.data?.tracks ?? []),
  );
  const searchRemoteError =
    keyword && !directVideoId
      ? (search.data?.pages[0]?.remoteError ?? null)
      : null;
  const reading = directVideoId ? directParts : keyword ? search : recommended;
  const selection = useTrackSelection(
    tracks.map(trackKey),
    directVideoId
      ? `parts:${directVideoId}`
      : keyword
        ? `search:${keyword}`
        : "discover",
  );
  const batch = useMusicBatch({
    tracks,
    selection,
    scope: keyword ? "search" : "discover",
  });
  const active = keyword ? "" : section;
  const navigation = {
    active,
    playlists: library.data?.playlists ?? [],
    select: (id: string) => {
      setSection(id);
      setKeyword("");
      setSearchInput("");
    },
  };

  return (
    <AppPageLayout
      title={<Trans>音乐</Trans>}
      showHome={false}
      scroll="content"
      width="full"
      contentDensity="compact"
      actions={
        <Button variant="ghost" size="icon-sm" asChild>
          <Link to="/music/player" aria-label={t({ message: "打开播放器" })}>
            <Headphones />
          </Link>
        </Button>
      }
    >
      <div className="flex min-h-0 flex-1 gap-4 lg:gap-6">
        <MusicNavigation {...navigation} />
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-4">
          <div className="flex items-center gap-2">
            <MusicSearch
              value={searchInput}
              change={setSearchInput}
              submit={setKeyword}
            />
            <MusicNavigation {...navigation} mobile />
          </div>
          {discovery || keyword ? (
            <>
              {selection.selecting ? (
                batch.header
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-col gap-1">
                    <h2 className="truncate text-sm font-semibold">
                      {directVideoId ? (
                        <Trans comment="通过粘贴 B站链接或 BV号直达的视频分集列表标题">
                          视频分集
                        </Trans>
                      ) : keyword ? (
                        <Trans>搜索结果</Trans>
                      ) : (
                        <Trans>发现音乐</Trans>
                      )}
                    </h2>
                    {directVideoId ? (
                      <p className="app-description truncate">
                        {directVideoId}
                      </p>
                    ) : keyword ? (
                      <p className="app-description truncate">{keyword}</p>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {tracks.length ? (
                      <>
                        <Button
                          variant="outline"
                          disabled={actions.busy}
                          onClick={selection.enter}
                        >
                          <ListChecks data-icon="inline-start" />
                          <Trans comment="进入歌曲多选模式进行批量操作">
                            多选
                          </Trans>
                        </Button>
                        <Button
                          variant="outline"
                          disabled={actions.busy}
                          onClick={() =>
                            void actions.run(() =>
                              enqueueMusic(tracks, "replace"),
                            )
                          }
                        >
                          <Play data-icon="inline-start" />
                          <Trans>播放全部</Trans>
                        </Button>
                      </>
                    ) : null}
                    {!keyword ? (
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={t({ message: "刷新推荐" })}
                        disabled={reading.isFetching}
                        onClick={() => void recommended.refetch()}
                      >
                        <RefreshCw />
                      </Button>
                    ) : null}
                  </div>
                </div>
              )}
              {(reading.error && !search.isFetchNextPageError) ||
              searchRemoteError ? (
                <MusicError
                  error={reading.error ?? searchRemoteError}
                  busy={reading.isFetching}
                  retry={() => void reading.refetch()}
                />
              ) : null}
              {reading.isLoading ? (
                <div
                  role="status"
                  className="flex flex-1 items-center justify-center"
                >
                  <Spinner />
                  <span className="sr-only">
                    <Trans>正在加载</Trans>
                  </span>
                </div>
              ) : tracks.length ? (
                <>
                  <TrackList
                    key={keyword || "discover"}
                    identity={keyword || "discover"}
                    tracks={
                      discovery && !selection.selecting
                        ? tracks.slice(6)
                        : tracks
                    }
                    selecting={selection.selecting}
                    selectedIds={selection.selectedIds}
                    onToggleSelect={selection.toggle}
                    header={
                      discovery && !selection.selecting ? (
                        <MusicHighlights
                          tracks={tracks.slice(0, 6)}
                          related={related.data?.tracks}
                        />
                      ) : undefined
                    }
                    footer={
                      keyword && !directVideoId ? (
                        <>
                          <ScrollLoadTrigger
                            enabled={
                              !!search.hasNextPage &&
                              !search.isFetching &&
                              !search.isError
                            }
                            cursor={keyword + ":" + search.data?.pages.length}
                            onLoadMore={() => void search.fetchNextPage()}
                          />
                          {search.isFetchingNextPage ? (
                            <div className="flex justify-center p-3">
                              <Spinner />
                            </div>
                          ) : null}
                          {search.isFetchNextPageError ? (
                            <MusicError
                              error={search.error}
                              retry={() => void search.fetchNextPage()}
                            />
                          ) : null}
                        </>
                      ) : undefined
                    }
                  />
                  {batch.dock}
                </>
              ) : !reading.error ? (
                <MusicEmpty search={!!keyword} />
              ) : null}
              {batch.dialogs}
            </>
          ) : section === "downloads" ? (
            <DownloadsPanel read={downloads} />
          ) : (
            <LibraryPanel
              key={section}
              selected={section}
              history={section === "recent"}
              read={library}
            />
          )}
        </div>
      </div>
    </AppPageLayout>
  );
}
