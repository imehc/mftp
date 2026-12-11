import { useLingui } from "@lingui/react/macro";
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
import { MusicError } from "./MusicNotice";
import PartsDialog from "./PartsDialog";
import { activateTrack, playbackLabels, trackPlayback } from "./playback";
import PlaylistPickerDialog from "./PlaylistPickerDialog";
import { downloadsQuery, libraryQuery } from "./queries";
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
  hideDownloadedAction = false,
}: {
  track: MusicTrack;
  extra?: MusicRowAction[];
  hideDownloadedAction?: boolean;
}) {
  const { t } = useLingui();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [subDialog, setSubDialog] = useState<"playlists" | "parts" | null>(
    null,
  );
  const desktop = useDesktopLayout();
  const library = useQuery({
    ...libraryQuery(),
    enabled: sheetOpen || menuOpen,
  });
  const downloads = useQuery({
    ...downloadsQuery(),
    enabled: sheetOpen || menuOpen,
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

  async function perform(operation: () => Promise<unknown>) {
    if (await actions.run(operation)) setSheetOpen(false);
  }

  function openSub(kind: "playlists" | "parts") {
    setSheetOpen(false);
    setSubDialog(kind);
  }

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
      } else {
        toast.success(
          t({
            message: "已开始下载",
            comment: "点击下载歌曲后任务已启动的短暂提示",
          }),
        );
      }
    });
    if (ok) setSheetOpen(false);
  }

  const downloadPercent = activeDownload
    ? downloadProgressPercent(activeDownload)
    : null;
  const downloadAction: MusicRowAction | null = activeDownload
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
      ? hideDownloadedAction
        ? null
        : {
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
      run: () => openSub("playlists"),
    },
    ...(downloadAction ? [downloadAction] : []),
    {
      label: t({
        message: "查看分集",
        comment: "查看 B站视频的多 P 分集列表",
      }),
      icon: ListVideo,
      run: () => openSub("parts"),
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
              if (subDialog) event.preventDefault();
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
      ) : (
        <Dialog
          open={sheetOpen}
          onOpenChange={(value) => {
            if (!actions.busy) setSheetOpen(value);
          }}
        >
          <DialogTrigger asChild>{trigger}</DialogTrigger>
          <ActionListSheetContent
            header={
              <>
                <DialogTitle className="truncate">{displayTitle}</DialogTitle>
                <DialogDescription className="truncate">
                  {track.creator}
                </DialogDescription>
              </>
            }
          >
            {items.map(({ label, icon: Icon, run, disabled, destructive }) => (
              <Button
                key={label}
                type="button"
                density="row"
                variant={destructive ? "destructive" : "ghost"}
                disabled={actions.busy || disabled}
                onClick={() => {
                  if (extra?.some((item) => item.label === label))
                    setSheetOpen(false);
                  run();
                }}
              >
                <Icon />
                {label}
              </Button>
            ))}
            {library.error ? (
              <MusicError
                error={library.error}
                busy={library.isFetching}
                retry={() => void library.refetch()}
              />
            ) : null}
          </ActionListSheetContent>
        </Dialog>
      )}
      <PlaylistPickerDialog
        open={subDialog === "playlists"}
        onOpenChange={(value) => {
          if (!value) setSubDialog(null);
        }}
        tracks={[track]}
        subtitle={displayTitle}
        onBack={
          desktop
            ? undefined
            : () => {
                setSubDialog(null);
                setSheetOpen(true);
              }
        }
      />
      <PartsDialog
        open={subDialog === "parts"}
        onOpenChange={(value) => {
          if (!value) setSubDialog(null);
        }}
        track={track}
        displayTitle={displayTitle}
        onBack={
          desktop
            ? undefined
            : () => {
                setSubDialog(null);
                setSheetOpen(true);
              }
        }
      />
    </>
  );
}
