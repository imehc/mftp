import { Trans, useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import {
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
} from "lucide-react";
import { type ComponentProps, useState } from "react";

import type { MusicTrack } from "~/bindings";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
import {
  DialogLayoutBody,
  DialogLayoutContent,
  DialogLayoutHeader,
} from "~/components/ui/dialog-layout";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { Spinner } from "~/components/ui/spinner";
import { TOUCH_TARGET_CLASS } from "~/lib/touch";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import { MusicEmpty, MusicError } from "./MusicNotice";
import { activateTrack, playbackLabels, trackPlayback } from "./playback";
import { libraryQuery, partsQuery } from "./queries";
import { enqueueMusic, trackKey, useMusicSession } from "./session";
import { useMusicActions } from "./use-music-actions";

export interface MusicRowAction {
  label: string;
  icon: LucideIcon;
  run: () => void;
  disabled?: boolean;
  destructive?: boolean;
}

/** 歌曲菜单的高亮和触控使用同一个整行区域，图标和文字的留白放在行内。 */
function TrackActionRow({
  destructive,
  ...props
}: ComponentProps<"button"> & { destructive?: boolean }) {
  return (
    <button
      type="button"
      className={cn(
        TOUCH_TARGET_CLASS,
        "focus-visible:outline-ring flex w-full shrink-0 items-center gap-2 px-4 py-2 text-start text-sm font-medium outline-none select-none focus-visible:outline-2 focus-visible:-outline-offset-2 disabled:pointer-events-none disabled:opacity-50 md:rounded-lg md:px-2.5 [&_svg]:size-(--ui-icon-size) [&_svg]:shrink-0",
        destructive
          ? "text-destructive hover:bg-destructive/10 focus-visible:bg-destructive/10 active:bg-destructive/10"
          : "hover:bg-accent focus-visible:bg-accent active:bg-accent",
      )}
      {...props}
    />
  );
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
  const parts = useQuery({
    ...partsQuery(track.videoId),
    enabled: open && panel === "parts",
  });
  const actions = useMusicActions();
  const snapshot = useMusicSession((store) => store.snapshot);
  const playback = trackPlayback(snapshot, track);
  const favorite =
    library.data?.favorites.some(
      (item) => trackKey(item) === trackKey(track),
    ) ?? false;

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
        <DialogLayoutContent
          placement="responsive-sheet"
          showCloseButton={false}
          className="grid-rows-[auto_minmax(0,1fr)] max-md:gap-0 max-md:px-0 max-md:pt-3 max-md:pb-(--safe-bottom,0px)"
        >
          <DialogLayoutHeader
            showCloseButton
            className="max-md:px-4 max-md:pb-2"
          >
            <DialogTitle>
              {panel === "playlists" ? (
                <Trans>添加到歌单</Trans>
              ) : panel === "parts" ? (
                <Trans comment="选择 B站视频的分 P 歌曲">选择歌曲</Trans>
              ) : (
                track.title
              )}
            </DialogTitle>
            <DialogDescription>{track.creator}</DialogDescription>
          </DialogLayoutHeader>
          <DialogLayoutBody className="flex flex-col gap-2 max-md:gap-0">
            {panel === "actions" ? (
              items.map(({ label, icon: Icon, run, disabled, destructive }) => (
                <TrackActionRow
                  key={label}
                  destructive={destructive}
                  disabled={actions.busy || disabled}
                  onClick={() => {
                    if (extra?.some((item) => item.label === label))
                      setOpen(false);
                    run();
                  }}
                >
                  <Icon />
                  {label}
                </TrackActionRow>
              ))
            ) : (
              <TrackActionRow
                onClick={() => {
                  if (desktop) setOpen(false);
                  else setPanel("actions");
                }}
              >
                <Trans>返回</Trans>
              </TrackActionRow>
            )}
            {panel === "playlists" ? (
              <>
                {library.data?.playlists.map((playlist) => (
                  <TrackActionRow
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
                  </TrackActionRow>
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
                  <TrackActionRow
                    key={part.partId}
                    disabled={actions.busy}
                    onClick={() => void perform(() => activateTrack(part))}
                  >
                    <span className="text-muted-foreground shrink-0 text-xs">
                      {part.page}
                    </span>
                    <span className="truncate">{part.title}</span>
                  </TrackActionRow>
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
          </DialogLayoutBody>
        </DialogLayoutContent>
      </Dialog>
    </>
  );
}
