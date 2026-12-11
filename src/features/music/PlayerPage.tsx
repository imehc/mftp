import { Trans, useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { useEffect, useState } from "react";

import type { AppError } from "~/bindings";
import AppPageLayout from "~/components/AppPageLayout";
import { Button } from "~/components/ui/button";
import { Spinner } from "~/components/ui/spinner";
import { BackLink } from "~/features/navigation/BackLink";
import { toIpcError } from "~/lib/errors";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import { resolveTrackTitle } from "./download-store";
import FavoriteButton from "./FavoriteButton";
import MusicArtwork from "./MusicArtwork";
import { MusicEmpty, MusicError } from "./MusicNotice";
import { currentPlaybackIntent } from "./playback";
import PlayerControls from "./PlayerControls";
import { downloadsQuery } from "./queries";
import QueuePanel from "./QueuePanel";
import { controlMusic, refreshSession, useMusicSession } from "./session";
import SleepTimerButton from "./SleepTimerButton";
import TrackActions from "./TrackActions";
import VolumeControl from "./VolumeControl";

export default function PlayerPage() {
  const { t } = useLingui();
  const state = useMusicSession((store) => store.snapshot);
  const track = state.queue.find(
    (entry) => entry.id === state.currentId,
  )?.track;
  const downloads = useQuery({ ...downloadsQuery(), enabled: !!track });
  const title = track ? resolveTrackTitle(track, downloads.data) : "";
  const [error, setError] = useState<AppError | null>(null);
  const [loading, setLoading] = useState(true);
  const desktop = useDesktopLayout();

  async function read() {
    setLoading(true);
    try {
      await refreshSession();
      setError(null);
    } catch (error) {
      setError(toIpcError(error).payload);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let disposed = false;
    void refreshSession()
      .catch((error) => {
        if (!disposed) setError(toIpcError(error).payload);
      })
      .finally(() => {
        if (!disposed) setLoading(false);
      });
    return () => {
      disposed = true;
    };
  }, []);

  useEffect(() => {
    if (!desktop) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target?.closest(
          'input, textarea, select, button, a, [role="slider"], [role="dialog"], [role="alertdialog"], [contenteditable="true"]',
        )
      ) {
        return;
      }
      const snapshot = useMusicSession.getState().snapshot;
      if (!snapshot.currentId) return;
      if (event.code === "Space") {
        event.preventDefault();
        const intent = currentPlaybackIntent(snapshot.status);
        void controlMusic({
          type: intent === "pause" ? "pause" : "play",
        }).catch(() => {});
      } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        if (!snapshot.duration) return;
        event.preventDefault();
        const delta = event.key === "ArrowRight" ? 5 : -5;
        const next = Math.min(
          snapshot.duration,
          Math.max(0, snapshot.position + delta),
        );
        void controlMusic({ type: "seek", value: next }).catch(() => {});
      } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
        event.preventDefault();
        const delta = event.key === "ArrowUp" ? 0.05 : -0.05;
        const next = Math.min(1, Math.max(0, (snapshot.volume ?? 1) + delta));
        void controlMusic({ type: "volume", value: next }).catch(() => {});
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [desktop]);

  return (
    <AppPageLayout
      title={<Trans comment="完整音乐播放页">正在播放</Trans>}
      showHome={false}
      leading={
        <Button variant="ghost" size="icon-sm" className="shrink-0" asChild>
          <BackLink to="/music" aria-label={t`返回音乐`} title={t`返回音乐`}>
            <ArrowLeft />
          </BackLink>
        </Button>
      }
      scroll={desktop ? "content" : "page"}
      bottomInset="scroll"
      contentDensity="compact"
      actions={track ? <SleepTimerButton /> : undefined}
    >
      {error || state.error ? (
        <MusicError
          error={error ?? state.error}
          busy={loading}
          retry={() => {
            if (error) void read();
            else
              void controlMusic({ type: "play" }).catch((error) =>
                setError(toIpcError(error).payload),
              );
          }}
        />
      ) : null}
      {loading ? (
        <div className="flex justify-center">
          <Spinner />
        </div>
      ) : null}
      <div className="flex min-w-0 flex-1 flex-col md:min-h-0 md:flex-row md:gap-4 lg:gap-8">
        <section
          aria-label={t({
            message: "当前歌曲",
            comment: "完整播放器的封面与播放控件",
          })}
          className="mx-auto flex w-full max-w-md flex-1 flex-col md:mx-0 md:min-h-0 md:w-[46%] md:max-w-96 md:flex-none md:overflow-y-auto"
        >
          {track ? (
            <div className="flex flex-1 flex-col gap-5 pb-2 md:my-auto md:flex-none md:gap-4 md:py-4">
              <div className="flex flex-1 items-center justify-center py-2 md:flex-none">
                <div className="aspect-square w-[min(92%,44dvh,22rem)] md:w-[min(85%,36dvh,16rem)]">
                  <MusicArtwork url={track.artworkUrl} />
                </div>
              </div>
              <div className="flex w-full items-center gap-1">
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <h2 className="line-clamp-2 text-xl leading-tight font-semibold wrap-anywhere md:text-base">
                    {title}
                  </h2>
                  <p className="text-muted-foreground truncate text-sm">
                    {track.creator}
                  </p>
                </div>
                <FavoriteButton track={track} />
                {!desktop ? <VolumeControl /> : null}
                <TrackActions track={track} />
              </div>
              <PlayerControls />
            </div>
          ) : !loading && !error ? (
            <MusicEmpty local />
          ) : null}
        </section>
        {desktop ? <QueuePanel /> : null}
      </div>
    </AppPageLayout>
  );
}
