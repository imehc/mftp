import { Trans, useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  Check,
  Compass,
  Download,
  FileText,
  ListPlus,
  Music2,
  X,
} from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { toast } from "sonner";

import type { AppError, MusicTrack } from "~/bindings";
import { ToolPageHeader } from "~/components/ToolPageHeader";
import { Button } from "~/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { StateView } from "~/components/workbench";
import { BackLink } from "~/features/navigation/BackLink";
import { describeError, toIpcError } from "~/lib/errors";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import { resolveTrackMeta } from "./downloads/download-store";
import { useTrackDownload } from "./downloads/use-track-download";
import PlaylistPickerDialog from "./library/PlaylistPickerDialog";
import LyricsView from "./lyrics/LyricsView";
import { currentPlaybackIntent } from "./player/playback";
import PlayerControls from "./player/PlayerControls";
import SleepTimerButton from "./player/SleepTimerButton";
import VolumeControl from "./player/VolumeControl";
import { downloadsQuery } from "./queries";
import QueuePanel from "./queue/QueuePanel";
import QueueSheet from "./queue/QueueSheet";
import { controlMusic, refreshSession, useMusicSession } from "./session";
import FavoriteButton from "./tracks/FavoriteButton";
import MusicArtwork from "./tracks/MusicArtwork";
import { MusicError } from "./tracks/MusicNotice";
import TrackActions from "./tracks/TrackActions";

function DeckDownloadButton({ track }: { track: MusicTrack }) {
  const { t } = useLingui();
  const download = useTrackDownload(track, true);
  const downloadPercent = download.percent;

  const label = download.activeDownload
    ? downloadPercent !== null
      ? t({
          message: `取消下载（${downloadPercent}%）`,
          comment: "取消进行中的音乐下载，括号内是当前进度百分比",
        })
      : t({
          message: "取消下载",
          comment: "取消正在排队或下载中的音乐任务",
        })
    : download.downloaded
      ? t({ message: "已下载", comment: "歌曲已下载到应用内的状态标识" })
      : download.cached
        ? t({
            message: "保存到已下载",
            comment: "该歌曲已有完整播放缓存，可直接保存为已下载",
          })
        : t({ message: "下载", comment: "将歌曲下载到应用内" });

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          disabled={download.busy || Boolean(download.downloaded)}
          aria-label={label}
          className={
            download.downloaded
              ? "text-primary opacity-100 disabled:opacity-75"
              : undefined
          }
          onClick={() => {
            if (download.activeDownload) void download.cancel();
            else if (!download.downloaded) void download.start();
          }}
        >
          {download.activeDownload ? (
            <X aria-hidden />
          ) : download.downloaded ? (
            <Check aria-hidden />
          ) : (
            <Download aria-hidden />
          )}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

export default function PlayerPage() {
  const { t } = useLingui();
  const state = useMusicSession((store) => store.snapshot);
  const track = state.queue.find(
    (entry) => entry.id === state.currentId,
  )?.track;
  const downloads = useQuery({ ...downloadsQuery(), enabled: !!track });
  const meta = track ? resolveTrackMeta(track, downloads.data) : null;
  const title = meta?.title ?? "";
  const creator = meta?.creator ?? "";
  const [error, setError] = useState<AppError | null>(null);
  const [loading, setLoading] = useState(() => !state.currentId);
  const [playlistOpen, setPlaylistOpen] = useState(false);
  const [showLyrics, setShowLyrics] = useState(false);
  const previousVolume = useRef(0.8);
  const desktop = useDesktopLayout();

  async function read() {
    setLoading(true);
    try {
      await refreshSession();
      setError(null);
    } catch (err) {
      setError(toIpcError(err).payload);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let disposed = false;
    void refreshSession()
      .catch((err) => {
        if (!disposed) setError(toIpcError(err).payload);
      })
      .finally(() => {
        if (!disposed) setLoading(false);
      });
    return () => {
      disposed = true;
    };
  }, []);

  const reportControlError = useEffectEvent((error: unknown) => {
    toast.error(describeError(error, t));
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.isComposing ||
        event.key === "Process" ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey
      ) {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (
        target?.closest(
          'input, textarea, select, button, a, [role="slider"], [role="dialog"], [role="alertdialog"], [contenteditable="true"]',
        )
      ) {
        return;
      }
      const { snapshot, playbackProgress } = useMusicSession.getState();
      if (!snapshot.currentId) return;
      if (event.code === "Space") {
        event.preventDefault();
        const intent = currentPlaybackIntent(snapshot.status);
        void controlMusic({
          type: intent === "pause" ? "pause" : "play",
        }).catch(reportControlError);
      } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        if (!playbackProgress.duration) return;
        event.preventDefault();
        const delta = event.key === "ArrowRight" ? 5 : -5;
        const next = Math.min(
          playbackProgress.duration,
          Math.max(0, playbackProgress.position + delta),
        );
        void controlMusic({ type: "seek", value: next }).catch(
          reportControlError,
        );
      } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
        event.preventDefault();
        const delta = event.key === "ArrowUp" ? 0.05 : -0.05;
        const next = Math.min(1, Math.max(0, (snapshot.volume ?? 1) + delta));
        void controlMusic({ type: "volume", value: next }).catch(
          reportControlError,
        );
      } else if (event.key === "m" || event.key === "M") {
        event.preventDefault();
        const currentVolume = snapshot.volume ?? 1;
        if (currentVolume > 0) previousVolume.current = currentVolume;
        const next = currentVolume > 0 ? 0 : previousVolume.current;
        void controlMusic({ type: "volume", value: next }).catch(
          reportControlError,
        );
      } else if (event.key === "Escape" && !event.defaultPrevented) {
        setShowLyrics(false);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <main
      data-bottom-inset="scroll"
      className="ui-density-adaptive bg-background text-foreground flex h-full min-h-0 flex-col overflow-hidden"
    >
      <ToolPageHeader
        showHome={false}
        title={<Trans comment="完整音乐播放页">正在播放</Trans>}
        leading={
          <Button variant="ghost" size="icon-sm" className="shrink-0" asChild>
            <BackLink to="/music" aria-label={t`返回音乐`} title={t`返回音乐`}>
              <ArrowLeft />
            </BackLink>
          </Button>
        }
        trailing={
          !desktop && track && !showLyrics ? <SleepTimerButton /> : undefined
        }
      />

      {error || state.error ? (
        <div className="border-border/80 shrink-0 border-b px-4 py-2">
          <MusicError
            error={error ?? state.error}
            busy={loading}
            retry={() => {
              if (error) void read();
              else
                void controlMusic({ type: "play" }).catch((err) =>
                  setError(toIpcError(err).payload),
                );
            }}
          />
        </div>
      ) : null}

      {loading && !track ? (
        <StateView
          kind="loading"
          className="flex-1"
          title={<Trans>加载中…</Trans>}
        />
      ) : !track || !meta ? (
        <StateView
          kind="empty"
          className="flex-1"
          icon={<Music2 className="size-4" />}
          title={
            <Trans comment="音乐本地收藏、歌单或历史为空">这里还没有音乐</Trans>
          }
          description={<Trans>搜索歌曲，收藏喜欢的音乐</Trans>}
          action={
            <Button variant="soft" size="sm" asChild>
              <Link to="/music">
                <Compass data-icon="inline-start" />
                <Trans>发现音乐</Trans>
              </Link>
            </Button>
          }
        />
      ) : (
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden md:flex-row">
          {/* 左侧主舞台：封面模式与全区沉浸歌词模式切换（桌面与移动端统一） */}
          {showLyrics ? (
            <section
              aria-label={t`歌词`}
              className="flex min-h-0 flex-1 flex-col overflow-hidden"
            >
              <LyricsView
                key={meta.key}
                track={track}
                meta={meta}
                onClose={() => setShowLyrics(false)}
              />
            </section>
          ) : (
            <section
              aria-label={t({
                message: "当前歌曲",
                comment: "完整播放器的封面与播放控件",
              })}
              className="app-scroll-safe-end flex min-h-0 flex-1 flex-col overflow-y-auto px-5 py-6 md:px-8 lg:px-12"
            >
              <div className="mx-auto my-auto flex w-full max-w-md flex-col gap-4 md:gap-6">
                {/* 封面：点击切换沉浸式歌词 */}
                <div className="flex items-center justify-center">
                  <button
                    type="button"
                    onClick={() => setShowLyrics(true)}
                    aria-label={t`查看歌词`}
                    className="focus-visible:ring-ring motion-safe:animate-in motion-safe:fade-in-0 relative aspect-square w-[min(100%,38dvh,22rem)] cursor-pointer overflow-hidden rounded-2xl outline-none focus-visible:ring-2 motion-safe:duration-200 md:w-[min(100%,42dvh,22rem)]"
                  >
                    <MusicArtwork
                      url={track.artworkUrl}
                      customKey={meta.key}
                      hasCustomArtwork={meta.hasCustomArtwork}
                      customRevision={meta.artworkRevision}
                      className="rounded-2xl shadow-sm"
                    />
                  </button>
                </div>

                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <h2 className="line-clamp-2 text-xl leading-snug font-semibold wrap-anywhere">
                      {title}
                    </h2>
                    <p className="text-muted-foreground truncate text-sm">
                      {creator}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5 pt-0.5">
                    <FavoriteButton track={track} />
                    {desktop ? (
                      <>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              aria-label={t({ message: "添加到歌单" })}
                              onClick={() => setPlaylistOpen(true)}
                            >
                              <ListPlus aria-hidden />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>
                            <Trans>添加到歌单</Trans>
                          </TooltipContent>
                        </Tooltip>
                        <DeckDownloadButton track={track} />
                      </>
                    ) : null}
                    <TrackActions track={track} />
                  </div>
                </div>

                <PlayerControls
                  trailing={!desktop ? <QueueSheet /> : undefined}
                />

                <div className="border-border/70 flex items-center justify-between gap-3 border-t pt-4">
                  {desktop ? (
                    <>
                      <SleepTimerButton />
                      <VolumeControl presentation="inline" />
                    </>
                  ) : (
                    <>
                      <VolumeControl presentation="popover" />
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setShowLyrics(true)}
                      >
                        <FileText data-icon="inline-start" aria-hidden />
                        <Trans>歌词</Trans>
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setPlaylistOpen(true)}
                      >
                        <ListPlus data-icon="inline-start" aria-hidden />
                        <Trans>添加到歌单</Trans>
                      </Button>
                    </>
                  )}
                </div>
              </div>
            </section>
          )}

          {/* 右侧：桌面常驻实时播放队列 */}
          {desktop ? (
            <aside className="border-border/80 bg-canvas/45 flex min-h-0 w-80 shrink-0 flex-col overflow-hidden border-l lg:w-96 xl:w-[26rem]">
              <QueuePanel />
            </aside>
          ) : null}
        </div>
      )}

      {track ? (
        <PlaylistPickerDialog
          open={playlistOpen}
          onOpenChange={setPlaylistOpen}
          tracks={[track]}
          subtitle={title}
        />
      ) : null}
    </main>
  );
}
