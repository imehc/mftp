import { Trans, useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import { Link, useRouterState } from "@tanstack/react-router";
import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "~/components/ui/button";
import { useDockOffsetStore } from "~/features/transfers/dock-offset";

import { resolveTrackTitle } from "./download-store";
import MusicArtwork from "./MusicArtwork";
import PlayerControls from "./PlayerControls";
import { downloadsQuery } from "./queries";
import QueueSheet from "./QueueSheet";
import { controlMusic, useMusicSession } from "./session";
import { useMusicActions } from "./use-music-actions";

export default function MiniPlayer() {
  const { t } = useLingui();
  const actions = useMusicActions();
  const path = useRouterState({ select: (state) => state.location.pathname });
  const state = useMusicSession((store) => store.snapshot);
  const setMiniPlayerHeight = useDockOffsetStore(
    (store) => store.setMiniPlayerHeight,
  );
  const containerRef = useRef<HTMLElement>(null);
  // 允许用户手动收起迷你播放条；切换到新曲目或再次播放时自动重新显现。
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);
  const activeKey = state.currentId ? `${state.currentId}:${state.status}` : "";
  const dismissed =
    dismissedKey !== null &&
    dismissedKey === state.currentId &&
    state.status !== "playing";

  const track = state.queue.find(
    (entry) => entry.id === state.currentId,
  )?.track;
  const hidden = !track || path === "/music/player" || dismissed;
  const downloads = useQuery({
    ...downloadsQuery(),
    enabled: !hidden,
  });

  useEffect(() => {
    const element = containerRef.current;
    if (hidden || !element) {
      setMiniPlayerHeight(0);
      return;
    }

    const report = () => {
      setMiniPlayerHeight(Math.round(element.getBoundingClientRect().height));
    };

    report();
    const observer = new ResizeObserver(report);
    observer.observe(element);
    return () => {
      observer.disconnect();
      setMiniPlayerHeight(0);
    };
  }, [hidden, activeKey, setMiniPlayerHeight]);

  if (hidden || !track) return null;
  const title = resolveTrackTitle(track, downloads.data);

  const trackMeta = (
    <>
      <span className="size-9 shrink-0">
        <MusicArtwork url={track.artworkUrl} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-sm font-medium">{title}</span>
        <span className="text-muted-foreground truncate text-xs">
          {state.error ? <Trans>播放遇到问题，点此重试</Trans> : track.creator}
        </span>
      </span>
    </>
  );

  return (
    <section
      ref={containerRef}
      aria-label={t({ message: "迷你播放器", comment: "全局底部音乐控制栏" })}
      className="ui-density-adaptive bg-canvas/95 shrink-0 border-t backdrop-blur-xs"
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
          className="bg-primary h-full transition-[width] duration-200 motion-reduce:transition-none"
          style={{
            width:
              Math.min(100, (state.position / (state.duration || 1)) * 100) +
              "%",
          }}
        />
      </div>
      <div className="flex items-center gap-1.5 px-3 py-1.5 md:px-4">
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
            className="focus-visible:ring-ring flex min-w-0 flex-1 items-center gap-2.5 rounded-lg text-left outline-none focus-visible:ring-2"
          >
            {trackMeta}
          </button>
        ) : (
          <Link
            to="/music/player"
            className="focus-visible:ring-ring flex min-w-0 flex-1 items-center gap-2.5 rounded-lg outline-none focus-visible:ring-2"
          >
            {trackMeta}
          </Link>
        )}
        <PlayerControls compact />
        <QueueSheet />
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t({ message: "收起播放条", comment: "收起迷你播放器" })}
          title={t({ message: "收起播放条", comment: "收起迷你播放器" })}
          onClick={() => {
            if (state.status === "playing") {
              void actions.run(() => controlMusic({ type: "pause" }));
            }
            setDismissedKey(state.currentId ?? null);
          }}
        >
          <X />
        </Button>
      </div>
    </section>
  );
}
