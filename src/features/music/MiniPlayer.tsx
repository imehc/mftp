import { Trans, useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import { Link, useRouterState } from "@tanstack/react-router";
import { ListMusic } from "lucide-react";

import { Button } from "~/components/ui/button";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import { resolveTrackTitle } from "./download-store";
import MusicArtwork from "./MusicArtwork";
import PlayerControls from "./PlayerControls";
import { downloadsQuery } from "./queries";
import QueueSheet from "./QueueSheet";
import { controlMusic, useMusicSession } from "./session";
import { useMusicActions } from "./use-music-actions";

export default function MiniPlayer() {
  const { t } = useLingui();
  const desktop = useDesktopLayout();
  const actions = useMusicActions();
  const path = useRouterState({ select: (state) => state.location.pathname });
  const state = useMusicSession((store) => store.snapshot);
  const track = state.queue.find(
    (entry) => entry.id === state.currentId,
  )?.track;
  const downloads = useQuery({
    ...downloadsQuery(),
    enabled: !!track && path !== "/music/player",
  });
  if (!track || path === "/music/player") return null;
  const title = resolveTrackTitle(track, downloads.data);

  const trackMeta = (
    <>
      <span className="size-10 shrink-0">
        <MusicArtwork url={track.artworkUrl} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="truncate text-sm font-medium">{title}</span>
        <span className="text-muted-foreground truncate text-xs">
          {state.error ? <Trans>播放遇到问题，点此重试</Trans> : track.creator}
        </span>
      </span>
    </>
  );

  return (
    <section
      aria-label={t({ message: "迷你播放器", comment: "全局底部音乐控制栏" })}
      className="ui-density-adaptive bg-background shrink-0 border-t"
    >
      <div
        role="progressbar"
        aria-label={t({ message: "播放进度" })}
        aria-valuemin={0}
        aria-valuemax={state.duration || 1}
        aria-valuenow={state.position}
        className="bg-muted h-0.5"
      >
        <div
          className="bg-primary h-full"
          style={{
            width:
              Math.min(100, (state.position / (state.duration || 1)) * 100) +
              "%",
          }}
        />
      </div>
      <div className="flex items-center gap-2 px-3 py-2 md:px-4">
        {state.error ? (
          <button
            type="button"
            disabled={actions.busy}
            onClick={() =>
              void actions.run(() => controlMusic({ type: "play" }))
            }
            aria-label={t({
              message: `重试播放：${title}`,
              comment: "迷你播放器出错时直接重试播放",
            })}
            className="focus-visible:ring-ring flex min-w-0 flex-1 items-center gap-3 rounded-lg text-left outline-none focus-visible:ring-2"
          >
            {trackMeta}
          </button>
        ) : (
          <Link
            to="/music/player"
            className="focus-visible:ring-ring flex min-w-0 flex-1 items-center gap-3 rounded-lg outline-none focus-visible:ring-2"
          >
            {trackMeta}
          </Link>
        )}
        <PlayerControls compact />
        {desktop ? (
          <Button variant="ghost" size="icon-sm" asChild>
            <Link
              to="/music/player"
              aria-label={t({
                message: "播放队列",
                comment: "打开完整音乐队列",
              })}
            >
              <ListMusic />
            </Link>
          </Button>
        ) : (
          <QueueSheet />
        )}
      </div>
    </section>
  );
}
