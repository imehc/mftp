import { useLingui } from "@lingui/react/macro";
import {
  createLucideIcon,
  Pause,
  Play,
  Repeat,
  Repeat1,
  RotateCcw,
  Shuffle,
  SkipBack,
  SkipForward,
} from "lucide-react";
import { useState } from "react";

import type { MusicMode } from "~/bindings";
import { Button } from "~/components/ui/button";
import { Slider } from "~/components/ui/slider";
import { Spinner } from "~/components/ui/spinner";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import { currentPlaybackIntent, playbackLabels } from "./playback";
import QueueSheet from "./QueueSheet";
import { controlMusic, timestamp, useMusicSession } from "./session";
import { useMusicActions } from "./use-music-actions";
import VolumeControl from "./VolumeControl";

const modes: MusicMode[] = ["sequential", "loop", "repeatOne", "shuffle"];
const SequentialPlay = createLucideIcon("SequentialPlay", [
  ["path", { d: "M3 7h17m-4-4 4 4-4 4", key: "top" }],
  ["path", { d: "M3 17h17m-4-4 4 4-4 4", key: "bottom" }],
]);

function PlaybackTimeline() {
  const { t } = useLingui();
  const state = useMusicSession((store) => store.snapshot);
  const [scrub, setScrub] = useState<number | null>(null);
  const actions = useMusicActions();
  return (
    <div className="flex flex-col gap-2">
      <Slider
        aria-label={t({ message: "播放进度", comment: "音乐歌曲时间轴" })}
        min={0}
        max={state.duration || 1}
        step={0.1}
        value={[scrub ?? state.position]}
        disabled={!state.currentId || actions.busy || !state.duration}
        onValueChange={([value = 0]) => setScrub(value)}
        onValueCommit={([value = 0]) => {
          void actions
            .run(() => controlMusic({ type: "seek", value }))
            .finally(() => setScrub(null));
        }}
      />
      <div className="text-muted-foreground flex justify-between text-xs tabular-nums">
        <span>{timestamp(scrub ?? state.position)}</span>
        <span>{timestamp(state.duration)}</span>
      </div>
    </div>
  );
}

export default function PlayerControls({
  compact = false,
}: {
  compact?: boolean;
}) {
  const { t } = useLingui();
  const state = useMusicSession((store) => store.snapshot);
  const actions = useMusicActions();
  const desktop = useDesktopLayout();
  const intent = currentPlaybackIntent(state.status);
  const disabled = !state.currentId || actions.busy;
  const modeLabel = {
    sequential: t({ message: "顺序播放", comment: "依次播放队列中的歌曲" }),
    loop: t({ message: "列表循环", comment: "循环播放整个音乐队列" }),
    repeatOne: t({ message: "单曲循环", comment: "重复播放当前歌曲" }),
    shuffle: t({ message: "随机播放", comment: "随机选择下一首歌曲" }),
  }[state.mode];
  const ModeIcon = {
    sequential: SequentialPlay,
    loop: Repeat,
    repeatOne: Repeat1,
    shuffle: Shuffle,
  }[state.mode];
  const nextMode = modes[(modes.indexOf(state.mode) + 1) % modes.length];

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {!compact ? <PlaybackTimeline key={state.currentId} /> : null}
      <div
        className={
          compact
            ? "flex shrink-0 items-center gap-1"
            : "flex items-center justify-between md:grid md:grid-cols-[minmax(0,1fr)_auto_auto_auto_minmax(0,1fr)] md:gap-1 lg:gap-2"
        }
      >
        {!compact ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                className="justify-self-start"
                disabled={actions.busy}
                aria-label={modeLabel}
                onClick={() =>
                  void actions.run(() =>
                    controlMusic({ type: "mode", value: nextMode }),
                  )
                }
              >
                <ModeIcon />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{modeLabel}</TooltipContent>
          </Tooltip>
        ) : null}
        <Button
          variant="ghost"
          size="icon-sm"
          disabled={disabled}
          aria-label={t({ message: "上一首", comment: "播放上一首歌曲" })}
          onClick={() =>
            void actions.run(() => controlMusic({ type: "previous" }))
          }
        >
          <SkipBack />
        </Button>
        <Button
          variant={compact ? "ghost" : "default"}
          size={compact ? "icon" : "icon-lg"}
          disabled={disabled}
          aria-label={t(playbackLabels[intent])}
          onClick={() =>
            void actions.run(() =>
              controlMusic({ type: intent === "pause" ? "pause" : "play" }),
            )
          }
        >
          {state.status === "loading" ? (
            <Spinner />
          ) : intent === "pause" ? (
            <Pause />
          ) : intent === "retry" || intent === "replay" ? (
            <RotateCcw />
          ) : (
            <Play />
          )}
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          disabled={disabled}
          aria-label={t({ message: "下一首", comment: "播放下一首歌曲" })}
          onClick={() => void actions.run(() => controlMusic({ type: "next" }))}
        >
          <SkipForward />
        </Button>
        {!compact ? desktop ? <VolumeControl /> : <QueueSheet /> : null}
      </div>
      {!compact ? (
        <span className="sr-only" role="status">
          {modeLabel}
        </span>
      ) : null}
    </div>
  );
}
