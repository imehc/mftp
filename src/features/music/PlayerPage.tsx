import { Trans, useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import type { AppError } from "~/bindings";
import AppPageLayout from "~/components/AppPageLayout";
import { Spinner } from "~/components/ui/spinner";
import { toIpcError } from "~/lib/errors";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import { resolveTrackTitle } from "./download-store";
import MusicArtwork from "./MusicArtwork";
import { MusicEmpty, MusicError } from "./MusicNotice";
import PlayerControls from "./PlayerControls";
import { downloadsQuery } from "./queries";
import QueuePanel from "./QueuePanel";
import { controlMusic, refreshSession, useMusicSession } from "./session";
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

  return (
    <AppPageLayout
      title={<Trans comment="完整音乐播放页">正在播放</Trans>}
      scroll={desktop ? "content" : "page"}
      bottomInset="scroll"
      contentDensity="compact"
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
                  <h1 className="line-clamp-2 text-xl leading-tight font-semibold wrap-anywhere md:text-base">
                    {title}
                  </h1>
                  <p className="text-muted-foreground truncate text-sm">
                    {track.creator}
                  </p>
                </div>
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
