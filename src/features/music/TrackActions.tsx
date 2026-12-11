import { Trans, useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import {
  Check,
  Download,
  Heart,
  ListPlus,
  ListVideo,
  type LucideIcon,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SkipForward,
  X,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import type { MusicTrack } from "~/bindings";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
import { ActionListSheetContent } from "~/components/ui/dialog-layout";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { Spinner } from "~/components/ui/spinner";
import { musicDownload, musicDownloadCancel } from "~/lib/ipc";
import {
  invalidateData,
  queryClient,
  queryScopeGuard,
} from "~/lib/query-client";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import {
  downloadProgressPercent,
  findDownload,
  isTrackCached,
  useMusicDownloads,
} from "./download-store";
import { MusicEmpty, MusicError } from "./MusicNotice";
import { activateTrack, playbackLabels, trackPlayback } from "./playback";
import { downloadsQuery, libraryQuery, partsQuery } from "./queries";
import { enqueueMusic, trackKey, useMusicSession } from "./session";
import { useMusicActions } from "./use-music-actions";

export interface MusicRowAction {
  label: string;
  icon: LucideIcon;
  run: () => void;
  disabled?: boolean;
  destructive?: boolean;
}

export default function TrackActions({
  track,
  extra,
}: {
  track: MusicTrack;
  extra?: MusicRowAction[];
}) {
  const { t } = useLingui();
  const [open, setOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const desktop = useDesktopLayout();
  const [panel, setPanel] = useState<"actions" | "playlists" | "parts">(
    "actions",
  );
  const library = useQuery({ ...libraryQuery(), enabled: open || menuOpen });
  const downloads = useQuery({
    ...downloadsQuery(),
    enabled: open || menuOpen,
  });
  const parts = useQuery({
    ...partsQuery(track.videoId),
    enabled: open && panel === "parts",
  });
  const actions = useMusicActions();
  const snapshot = useMusicSession((store) => store.snapshot);
  const key = trackKey(track);
  const activeDownload = useMusicDownloads((store) => store.active[key]);
  const downloaded = findDownload(track, downloads.data);
  const cached = isTrackCached(track, downloads.data);
  const displayTitle = downloaded?.displayName ?? track.title;
  const playback = trackPlayback(snapshot, track);
  const favorite =
    library.data?.favorites.some((item) => trackKey(item) === key) ?? false;

  async function startDownload() {
    const valid = queryScopeGuard(queryClient, "music");
    const ok = await actions.run(async () => {
      const result = await musicDownload(track);
      if (result.status === "completed") {
        if (valid()) {
          void invalidateData(["music"]);
          void invalidateData(["about", "usage"]);
        }
        toast.success(
          result.fromCache
            ? t({
                message: "已从播放缓存保存到已下载",
                comment: "已缓存歌曲点击下载后直接本地保存成功的提示",
              })
            : t({
                message: "已保存到已下载",
                comment: "歌曲下载完成的短暂提示",
              }),
        );
      }
    });
    if (ok) setOpen(false);
  }

  const downloadPercent = activeDownload
    ? downloadProgressPercent(activeDownload)
    : null;
  const downloadAction: MusicRowAction = activeDownload
    ? {
        label:
          downloadPercent !== null
            ? t({
                message: `取消下载（${downloadPercent}%）`,
                comment: "取消进行中的音乐下载，括号内是当前进度百分比",
              })
            : t({
                message: "取消下载",
                comment: "取消正在排队或下载中的音乐任务",
              }),
        icon: X,
        run: () => void perform(() => musicDownloadCancel(key)),
      }
    : downloaded
      ? {
          label: t({
            message: "已下载",
            comment: "歌曲已下载到应用内的状态标识",
          }),
          icon: Check,
          disabled: true,
          run: () => {},
        }
      : {
          label: cached
            ? t({
                message: "保存到已下载",
                comment: "该歌曲已有完整播放缓存，可直接保存为已下载",
              })
            : t({
                message: "下载",
                comment: "将歌曲下载到应用内",
              }),
          icon: Download,
          run: () => void startDownload(),
        };

  async function perform(operation: () => Promise<unknown>) {
    if (await actions.run(operation)) setOpen(false);
  }

  function show(panel: "parts" | "playlists") {
    setPanel(panel);
    setOpen(true);
  }

  const items: MusicRowAction[] = [
    {
      label: t(playbackLabels[playback.intent]),
      icon: playback.active
        ? Pause
        : playback.intent === "retry"
          ? RotateCcw
          : Play,
      run: () => void perform(() => activateTrack(track)),
    },
    ...(playback.canPlayNext
      ? [
          {
            label: t({ message: "下一首播放" }),
            icon: SkipForward,
            run: () => void perform(() => enqueueMusic([track], "next")),
          },
        ]
      : []),
    ...(!playback.queued
      ? [
          {
            label: t({ message: "加入播放队列" }),
            icon: ListPlus,
            run: () => void perform(() => enqueueMusic([track], "append")),
          },
        ]
      : []),
    {
      label: favorite ? t({ message: "取消收藏" }) : t({ message: "收藏" }),
      icon: Heart,
      disabled: !library.data,
      run: () =>
        void perform(() =>
          actions.update({ type: "favorite", track, favorite: !favorite }),
        ),
    },
    {
      label: t({ message: "添加到歌单" }),
      icon: Plus,
      run: () => show("playlists"),
    },
    downloadAction,
    {
      label: t({ message: "选择歌曲", comment: "选择 B站视频的分 P 歌曲" }),
      icon: ListVideo,
      run: () => show("parts"),
    },
    ...(extra ?? []),
  ];
  const trigger = (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={t({
        message: "歌曲操作",
        comment: "打开歌曲的播放、收藏和歌单菜单",
      })}
    >
      <MoreHorizontal />
    </Button>
  );

  return (
    <>
      {desktop ? (
        <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
          <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            className="ui-density-adaptive"
            onCloseAutoFocus={(event) => {
              if (open) event.preventDefault();
            }}
          >
            <DropdownMenuGroup>
              {items.map(
                ({ label, icon: Icon, run, disabled, destructive }, index) => (
                  <div key={label}>
                    {extra?.length && index === items.length - extra.length ? (
                      <DropdownMenuSeparator />
                    ) : null}
                    <DropdownMenuItem
                      disabled={actions.busy || disabled}
                      variant={destructive ? "destructive" : "default"}
                      onSelect={run}
                    >
                      <Icon />
                      {label}
                    </DropdownMenuItem>
                  </div>
                ),
              )}
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
      <Dialog
        open={open}
        onOpenChange={(value) => {
          if (!actions.busy) setOpen(value);
        }}
      >
        {!desktop ? (
          <DialogTrigger asChild onClick={() => setPanel("actions")}>
            {trigger}
          </DialogTrigger>
        ) : null}
        <ActionListSheetContent
          header={
            <>
              <DialogTitle>
                {panel === "playlists" ? (
                  <Trans>添加到歌单</Trans>
                ) : panel === "parts" ? (
                  <Trans comment="选择 B站视频的分 P 歌曲">选择歌曲</Trans>
                ) : (
                  displayTitle
                )}
              </DialogTitle>
              <DialogDescription>{track.creator}</DialogDescription>
            </>
          }
        >
          {panel === "actions" ? (
            items.map(({ label, icon: Icon, run, disabled, destructive }) => (
              <Button
                key={label}
                type="button"
                density="row"
                variant={destructive ? "destructive" : "ghost"}
                disabled={actions.busy || disabled}
                onClick={() => {
                  if (extra?.some((item) => item.label === label))
                    setOpen(false);
                  run();
                }}
              >
                <Icon />
                {label}
              </Button>
            ))
          ) : (
            <Button
              type="button"
              density="row"
              variant="ghost"
              onClick={() => {
                if (desktop) setOpen(false);
                else setPanel("actions");
              }}
            >
              <Trans>返回</Trans>
            </Button>
          )}
          {panel === "playlists" ? (
            <>
              {library.data?.playlists.map((playlist) => (
                <Button
                  type="button"
                  density="row"
                  variant="ghost"
                  key={playlist.id}
                  disabled={
                    actions.busy ||
                    playlist.tracks.some(
                      (item) => trackKey(item) === trackKey(track),
                    )
                  }
                  onClick={() =>
                    void perform(() =>
                      actions.update({
                        type: "addToPlaylist",
                        id: playlist.id,
                        track,
                      }),
                    )
                  }
                >
                  <span className="truncate">{playlist.name}</span>
                </Button>
              ))}
              {library.data && !library.data.playlists.length ? (
                <MusicEmpty local />
              ) : null}
            </>
          ) : null}
          {panel === "parts" ? (
            <>
              {parts.isLoading ? <Spinner className="self-center" /> : null}
              {parts.error ? (
                <MusicError
                  error={parts.error}
                  busy={parts.isFetching}
                  retry={() => void parts.refetch()}
                />
              ) : null}
              {parts.data?.map((part) => (
                <Button
                  type="button"
                  density="row"
                  variant="ghost"
                  key={part.partId}
                  disabled={actions.busy}
                  onClick={() => void perform(() => activateTrack(part))}
                >
                  <span className="text-muted-foreground shrink-0 text-xs">
                    {part.page}
                  </span>
                  <span className="truncate">{part.title}</span>
                </Button>
              ))}
            </>
          ) : null}
          {library.error ? (
            <MusicError
              error={library.error}
              busy={library.isFetching}
              retry={() => void library.refetch()}
            />
          ) : null}
        </ActionListSheetContent>
      </Dialog>
    </>
  );
}
