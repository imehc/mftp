import { useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import {
  Check,
  Download,
  Ellipsis,
  Heart,
  ListPlus,
  ListVideo,
  type LucideIcon,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  SkipForward,
  X,
} from "lucide-react";
import { Fragment, useState } from "react";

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
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import TrackMetadataDialog from "../downloads/TrackMetadataDialog";
import { useTrackDownload } from "../downloads/use-track-download";
import PartsDialog from "../library/PartsDialog";
import PlaylistPickerDialog from "../library/PlaylistPickerDialog";
import {
  activateTrack,
  playbackLabels,
  trackPlayback,
} from "../player/playback";
import { downloadsQuery, libraryQuery } from "../queries";
import { enqueueMusic, trackKey, useMusicSession } from "../session";
import { MusicError } from "./MusicNotice";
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
  triggerSize = "icon-sm",
  triggerClassName,
}: {
  track: MusicTrack;
  extra?: MusicRowAction[];
  hideDownloadedAction?: boolean;
  triggerSize?: "icon-xs" | "icon-sm" | "icon";
  triggerClassName?: string;
}) {
  const { t } = useLingui();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [subDialog, setSubDialog] = useState<
    "playlists" | "parts" | "metadata" | null
  >(null);
  const desktop = useDesktopLayout();
  const open = sheetOpen || menuOpen;
  const library = useQuery({
    ...libraryQuery(),
    enabled: open,
  });
  const downloads = useQuery({
    ...downloadsQuery(),
    enabled: open || subDialog === "metadata",
  });
  const download = useTrackDownload(track, open);
  const actions = useMusicActions();
  const snapshot = useMusicSession((store) => store.snapshot);
  const key = trackKey(track);
  const matchedDownload =
    download.downloaded ??
    downloads.data?.downloads.find((item) => trackKey(item.track) === key);
  const displayTitle = matchedDownload?.displayName ?? track.title;
  const displayCreator = matchedDownload?.customCreator ?? track.creator;
  const playback = trackPlayback(snapshot, track);
  const favorite =
    library.data?.favorites.some((item) => trackKey(item) === key) ?? false;
  const busy = actions.busy || download.busy;

  async function perform(operation: () => Promise<unknown>) {
    if (await actions.run(operation)) setSheetOpen(false);
  }

  function openSub(kind: "playlists" | "parts" | "metadata") {
    setSheetOpen(false);
    setSubDialog(kind);
  }

  const downloadPercent = download.percent;
  const downloadAction: MusicRowAction | null = download.activeDownload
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
        run: () =>
          void download.cancel().then((ok) => {
            if (ok) setSheetOpen(false);
          }),
      }
    : download.downloaded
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
          label: download.cached
            ? t({
                message: "保存到已下载",
                comment: "该歌曲已有完整播放缓存，可直接保存为已下载",
              })
            : t({
                message: "下载",
                comment: "将歌曲下载到应用内",
              }),
          icon: Download,
          run: () =>
            void download.start().then((ok) => {
              if (ok) setSheetOpen(false);
            }),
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
    ...(matchedDownload && !hideDownloadedAction
      ? [
          {
            label: t`编辑歌曲信息`,
            icon: Pencil,
            run: () => openSub("metadata"),
          },
        ]
      : []),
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

  const triggerLabel = t({
    message: "歌曲操作",
    comment: "打开歌曲的播放、收藏和歌单菜单",
  });

  const trigger = (
    <Button
      type="button"
      variant="ghost"
      size={triggerSize}
      className={triggerClassName}
      aria-label={triggerLabel}
      title={triggerLabel}
    >
      <Ellipsis aria-hidden />
    </Button>
  );

  return (
    <>
      {desktop ? (
        <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
          <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            onCloseAutoFocus={(event) => {
              if (subDialog) event.preventDefault();
            }}
          >
            <DropdownMenuGroup>
              {items.map(
                ({ label, icon: Icon, run, disabled, destructive }, index) => (
                  <Fragment key={label}>
                    {extra?.length && index === items.length - extra.length ? (
                      <DropdownMenuSeparator />
                    ) : null}
                    <DropdownMenuItem
                      disabled={busy || disabled}
                      variant={destructive ? "destructive" : "default"}
                      onSelect={run}
                    >
                      <Icon />
                      {label}
                    </DropdownMenuItem>
                  </Fragment>
                ),
              )}
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        <Dialog
          open={sheetOpen}
          onOpenChange={(value) => {
            if (!busy) setSheetOpen(value);
          }}
        >
          <DialogTrigger asChild>{trigger}</DialogTrigger>
          <ActionListSheetContent
            header={
              <>
                <DialogTitle className="truncate">{displayTitle}</DialogTitle>
                <DialogDescription className="truncate">
                  {displayCreator}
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
                disabled={busy || disabled}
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
      <TrackMetadataDialog
        download={subDialog === "metadata" ? (matchedDownload ?? null) : null}
        onOpenChange={(value) => {
          if (!value) setSubDialog(null);
        }}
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
