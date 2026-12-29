import { Trans, useLingui } from "@lingui/react/macro";
import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
} from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import {
  ArrowLeft,
  Headphones,
  Library,
  ListChecks,
  ListMusic,
  Play,
  RefreshCw,
  Search,
  Shuffle,
} from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import { useState } from "react";

import ScrollLoadTrigger from "~/components/ScrollLoadTrigger";
import { ToolPageHeader } from "~/components/ToolPageHeader";
import { Button } from "~/components/ui/button";
import { Spinner } from "~/components/ui/spinner";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { StateView } from "~/components/workbench";
import {
  SURFACE_ENTER_TRANSITION,
  SURFACE_EXIT_TRANSITION,
} from "~/lib/motion";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import { useMusicDownloads } from "./downloads/download-store";
import DownloadsPanel from "./downloads/DownloadsPanel";
import { extractBilibiliVideoId } from "./library/bilibili-link";
import { discoveryTracks } from "./library/discovery-tracks";
import LibraryPanel from "./library/LibraryPanel";
import MusicHighlights from "./library/MusicHighlights";
import MusicNavigation from "./library/MusicNavigation";
import MusicSearch from "./library/MusicSearch";
import {
  downloadsQuery,
  libraryQuery,
  partsQuery,
  recommendationsQuery,
  searchQuery,
} from "./queries";
import QueuePanel from "./queue/QueuePanel";
import {
  controlMusic,
  enqueueMusic,
  trackKey,
  uniqueTracks,
  useMusicSession,
} from "./session";
import { MusicEmpty, MusicError } from "./tracks/MusicNotice";
import TrackList from "./tracks/TrackList";
import { useMusicActions } from "./tracks/use-music-actions";
import { useMusicBatch } from "./tracks/use-music-batch";
import { useTrackSelection } from "./tracks/use-track-selection";
import { useMusicViewStore } from "./view-state";

export default function MusicPage() {
  const { t } = useLingui();
  const desktop = useDesktopLayout();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const section = useMusicViewStore((state) => state.section);
  const keyword = useMusicViewStore((state) => state.keyword);
  const searchInput = useMusicViewStore((state) => state.searchInput);
  const queueDocked = useMusicViewStore((state) => state.queueDocked);
  const setSection = useMusicViewStore((state) => state.setSection);
  const setKeyword = useMusicViewStore((state) => state.setKeyword);
  const setSearchInput = useMusicViewStore((state) => state.setSearchInput);
  const clearSearch = useMusicViewStore((state) => state.clearSearch);
  const setQueueDocked = useMusicViewStore((state) => state.setQueueDocked);
  const toggleQueueDocked = useMusicViewStore(
    (state) => state.toggleQueueDocked,
  );

  const snapshot = useMusicSession((state) => state.snapshot);
  const activeDownloadsCount = useMusicDownloads(
    (state) => Object.keys(state.active).length,
  );
  const current = snapshot.queue.find(
    (entry) => entry.id === snapshot.currentId,
  )?.track;
  // 相似推荐种子与当前播放解耦：首次有曲目播放时自动锁定一次，试听相似推荐或切歌时
  // 不自动销毁重构整块区域（配合 keepPreviousData 杜绝高度塌陷与闪烁），支持按需手动更新。
  const [relatedSeed, setRelatedSeed] = useState<{
    videoId: string;
    title: string;
  } | null>(null);
  if (!relatedSeed && current) {
    setRelatedSeed({ videoId: current.videoId, title: current.title });
  }
  const activeRelatedSeed = relatedSeed;
  const relatedStale = Boolean(
    current &&
    activeRelatedSeed &&
    current.videoId !== activeRelatedSeed.videoId,
  );
  const library = useQuery(libraryQuery());
  const downloads = useQuery(downloadsQuery());
  const directVideoId = keyword ? extractBilibiliVideoId(keyword) : null;
  const discovery = !keyword && section === "discover";
  const recommended = useQuery({
    ...recommendationsQuery(null),
    gcTime: 30 * 60_000,
    enabled: discovery,
  });
  const related = useQuery({
    ...recommendationsQuery(activeRelatedSeed?.videoId ?? ""),
    enabled: discovery && !!activeRelatedSeed,
    placeholderData: keepPreviousData,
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
  const feed =
    discovery && recommended.isFetched
      ? discoveryTracks(
          recommended.data?.tracks,
          related.data?.tracks,
          downloads.data,
          library.data,
        )
      : undefined;
  const tracks = uniqueTracks(
    directVideoId
      ? (directParts.data ?? [])
      : keyword
        ? (search.data?.pages.flatMap((page) => page.tracks) ?? [])
        : (feed?.tracks ?? []),
  );
  const searchRemoteError =
    keyword && !directVideoId
      ? (search.data?.pages[0]?.remoteError ?? null)
      : null;
  const reading = directVideoId ? directParts : keyword ? search : recommended;
  const listId = keyword || `discover:${feed?.source ?? "popular"}`;
  const selection = useTrackSelection(
    tracks.map(trackKey),
    directVideoId
      ? `parts:${directVideoId}`
      : keyword
        ? `search:${keyword}`
        : listId,
  );
  const batch = useMusicBatch({
    tracks,
    selection,
    scope: keyword ? "search" : "discover",
  });
  const active = keyword ? "" : section;
  const highlights = feed?.source === "popular" && !selection.selecting;

  function refreshRelated() {
    if (!current) return;
    if (current.videoId === activeRelatedSeed?.videoId) void related.refetch();
    else setRelatedSeed({ videoId: current.videoId, title: current.title });
  }

  function goDiscover() {
    setSection("discover");
    clearSearch();
  }

  async function playShuffled() {
    if (!tracks.length) return;
    const copy = [...tracks];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    await actions.run(async () => {
      await enqueueMusic(copy, "replace");
      await controlMusic({ type: "mode", value: "shuffle" });
    });
  }

  const navCounts = {
    favorites: library.data?.favorites.length ?? 0,
    recent: library.data?.history.length ?? 0,
    downloads: downloads.data?.downloads.length ?? 0,
    activeDownloads: activeDownloadsCount,
  };

  return (
    <main
      data-bottom-inset="scroll"
      className="ui-density-adaptive bg-background text-foreground flex h-full min-h-0 flex-col overflow-hidden"
    >
      <ToolPageHeader
        showHome={false}
        title={<Trans>音乐</Trans>}
        trailing={
          <>
            {desktop ? (
              <MusicSearch
                value={searchInput}
                change={setSearchInput}
                submit={setKeyword}
                className="w-64 flex-none lg:w-80"
              />
            ) : (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={t({ message: "我的音乐" })}
                title={t({ message: "我的音乐" })}
                onClick={() => setMobileNavOpen(true)}
              >
                <Library aria-hidden />
              </Button>
            )}

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant={queueDocked ? "soft" : "ghost"}
                  size="icon-sm"
                  aria-pressed={queueDocked}
                  aria-label={t({
                    message: "播放队列",
                    comment: "打开播放队列",
                  })}
                  className="hidden lg:inline-flex"
                  onClick={toggleQueueDocked}
                >
                  <ListMusic aria-hidden />
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                <Trans>播放队列</Trans>
              </TooltipContent>
            </Tooltip>

            {!desktop && section !== "discover" && !keyword ? (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={t`搜索`}
                title={t`搜索`}
                onClick={() => setSection("discover")}
              >
                <Search aria-hidden />
              </Button>
            ) : null}

            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon-sm" asChild>
                  <Link
                    to="/music/player"
                    aria-label={t({ message: "打开播放器" })}
                  >
                    <Headphones aria-hidden />
                  </Link>
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                <Trans>打开播放器</Trans>
              </TooltipContent>
            </Tooltip>
          </>
        }
      />

      {!desktop && (section === "discover" || Boolean(keyword)) ? (
        <div className="border-border/80 shrink-0 border-b px-3 py-2">
          <MusicSearch
            value={searchInput}
            change={setSearchInput}
            submit={setKeyword}
          />
        </div>
      ) : null}

      <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
        <MusicNavigation
          active={active}
          playlists={library.data?.playlists ?? []}
          counts={navCounts}
          mobileOpen={mobileNavOpen}
          onMobileOpenChange={setMobileNavOpen}
          select={(id) => {
            setSection(id);
            clearSearch();
          }}
        />

        <section className="workbench-pane bg-background flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          {discovery || keyword ? (
            <>
              {selection.selecting ? (
                batch.header
              ) : (
                <div className="border-border/80 flex min-h-11 shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3.5 py-1.5 md:px-4">
                  <div className="flex min-w-0 items-center gap-2">
                    {keyword ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={t({ message: "清除搜索" })}
                        title={t({ message: "清除搜索" })}
                        onClick={clearSearch}
                      >
                        <ArrowLeft aria-hidden />
                      </Button>
                    ) : null}
                    <div className="flex min-w-0 items-baseline gap-2">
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
                        <span className="text-muted-foreground truncate font-mono text-xs">
                          {directVideoId}
                        </span>
                      ) : keyword ? (
                        <span className="text-muted-foreground truncate text-xs">
                          {keyword}
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    {tracks.length ? (
                      <>
                        <Button
                          type="button"
                          variant="soft"
                          size={desktop ? "sm" : "icon-sm"}
                          aria-label={desktop ? undefined : t`播放全部`}
                          title={desktop ? undefined : t`播放全部`}
                          disabled={actions.busy}
                          onClick={() =>
                            void actions.run(() =>
                              enqueueMusic(tracks, "replace"),
                            )
                          }
                        >
                          <Play
                            data-icon={desktop ? "inline-start" : undefined}
                            aria-hidden
                          />
                          {desktop ? <Trans>播放全部</Trans> : null}
                        </Button>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              disabled={actions.busy}
                              aria-label={t({
                                message: "随机播放",
                                comment: "随机选择下一首歌曲",
                              })}
                              onClick={() => void playShuffled()}
                            >
                              <Shuffle aria-hidden />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>
                            <Trans>随机播放</Trans>
                          </TooltipContent>
                        </Tooltip>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              disabled={actions.busy}
                              aria-label={t({
                                message: "多选",
                                comment: "进入歌曲多选模式进行批量操作",
                              })}
                              onClick={selection.enter}
                            >
                              <ListChecks aria-hidden />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>
                            <Trans>多选</Trans>
                          </TooltipContent>
                        </Tooltip>
                      </>
                    ) : null}
                    {!keyword ? (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label={t({ message: "刷新推荐" })}
                            disabled={reading.isFetching}
                            onClick={() => {
                              void recommended.refetch();
                              if (current) {
                                setRelatedSeed({
                                  videoId: current.videoId,
                                  title: current.title,
                                });
                              }
                            }}
                          >
                            <RefreshCw
                              aria-hidden
                              className={cn(
                                reading.isFetching &&
                                  "motion-safe:animate-spin",
                              )}
                            />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>
                          <Trans>刷新推荐</Trans>
                        </TooltipContent>
                      </Tooltip>
                    ) : null}
                  </div>
                </div>
              )}

              {(reading.error && !search.isFetchNextPageError) ||
              searchRemoteError ? (
                <div className="shrink-0 p-3 md:px-4">
                  <MusicError
                    error={reading.error ?? searchRemoteError}
                    busy={reading.isFetching}
                    retry={() => void reading.refetch()}
                  />
                </div>
              ) : null}

              {reading.isLoading && !tracks.length ? (
                <StateView
                  kind="loading"
                  className="flex-1"
                  title={<Trans>正在加载</Trans>}
                />
              ) : tracks.length ? (
                <>
                  <TrackList
                    key={listId}
                    identity={listId}
                    tracks={highlights ? tracks.slice(6) : tracks}
                    selecting={selection.selecting}
                    selectedIds={selection.selectedIds}
                    onToggleSelect={selection.toggle}
                    header={
                      highlights ? (
                        <MusicHighlights
                          tracks={tracks.slice(0, 6)}
                          related={related.data?.tracks}
                          relatedSeedTitle={activeRelatedSeed?.title}
                          relatedStale={relatedStale}
                          relatedFetching={related.isFetching}
                          onRefreshRelated={
                            current ? refreshRelated : undefined
                          }
                          hasMoreTracks={tracks.length > 6}
                        />
                      ) : feed && !selection.selecting ? (
                        <h3 className="text-muted-foreground px-3.5 pt-3 pb-1 text-xs font-medium md:px-4">
                          {feed.source === "related" ? (
                            <Trans>相似推荐</Trans>
                          ) : (
                            <Trans>我的音乐</Trans>
                          )}
                        </h3>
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
                            <div className="p-3 md:px-4">
                              <MusicError
                                error={search.error}
                                retry={() => void search.fetchNextPage()}
                              />
                            </div>
                          ) : null}
                        </>
                      ) : undefined
                    }
                  />
                  {batch.dock}
                </>
              ) : !reading.error ? (
                <div className="flex flex-1 items-center justify-center">
                  <MusicEmpty
                    search={!!keyword}
                    kind={keyword ? undefined : "discover"}
                    reset={keyword ? clearSearch : undefined}
                    action={
                      !keyword ? (
                        <Button
                          variant="soft"
                          size="sm"
                          disabled={reading.isFetching}
                          onClick={() => void recommended.refetch()}
                        >
                          <RefreshCw data-icon="inline-start" aria-hidden />
                          <Trans>刷新推荐</Trans>
                        </Button>
                      ) : undefined
                    }
                  />
                </div>
              ) : null}
              {batch.dialogs}
            </>
          ) : section === "downloads" ? (
            <DownloadsPanel read={downloads} onDiscover={goDiscover} />
          ) : (
            <LibraryPanel
              key={section}
              selected={section}
              history={section === "recent"}
              read={library}
              onDiscover={goDiscover}
            />
          )}
        </section>

        {/* 桌面宽屏可停靠播放队列分栏 */}
        <AnimatePresence initial={false}>
          {queueDocked ? (
            <m.aside
              key="music-docked-queue"
              initial={{ width: 0, opacity: 0 }}
              animate={{
                width: "auto",
                opacity: 1,
                transition: SURFACE_ENTER_TRANSITION,
              }}
              exit={{
                width: 0,
                opacity: 0,
                transition: SURFACE_EXIT_TRANSITION,
              }}
              className="workbench-pane border-border/80 bg-canvas/45 hidden min-h-0 shrink-0 flex-col overflow-hidden border-l lg:flex"
            >
              <div className="flex min-h-0 w-80 flex-1 flex-col xl:w-92">
                <QueuePanel onCloseDock={() => setQueueDocked(false)} />
              </div>
            </m.aside>
          ) : null}
        </AnimatePresence>
      </div>
    </main>
  );
}
