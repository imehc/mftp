import { useLingui } from "@lingui/react/macro";
import { cn } from "cn";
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
import { type ReactNode, useRef, useState } from "react";
import { toast } from "sonner";

import type { MusicMode } from "~/bindings";
import { Button } from "~/components/ui/button";
import { Slider } from "~/components/ui/slider";
import { Spinner } from "~/components/ui/spinner";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { describeError } from "~/lib/errors";

import { controlMusic, timestamp, useMusicSession } from "../session";
import { useMusicActions } from "../tracks/use-music-actions";
import { currentPlaybackIntent, playbackLabels } from "./playback";

const modes: MusicMode[] = ["sequential", "loop", "repeatOne", "shuffle"];
const SequentialPlay = createLucideIcon("SequentialPlay", [
  ["path", { d: "M3 7h17m-4-4 4 4-4 4", key: "top" }],
  ["path", { d: "M3 17h17m-4-4 4 4-4 4", key: "bottom" }],
]);

/** 共享播放模式切换按钮，供 PlayerControls 与 QueuePanel 头栏复用。 */
export function PlayModeButton({
  size = "icon-sm",
  className,
}: {
  size?: "icon-xs" | "icon-sm";
  className?: string;
}) {
  const { t } = useLingui();
  const mode = useMusicSession((store) => store.snapshot.mode);
  const actions = useMusicActions();
  const modeLabel = {
    sequential: t({ message: "顺序播放", comment: "依次播放队列中的歌曲" }),
    loop: t({ message: "列表循环", comment: "循环播放整个音乐队列" }),
    repeatOne: t({ message: "单曲循环", comment: "重复播放当前歌曲" }),
    shuffle: t({ message: "随机播放", comment: "随机选择下一首歌曲" }),
  }[mode];
  const ModeIcon = {
    sequential: SequentialPlay,
    loop: Repeat,
    repeatOne: Repeat1,
    shuffle: Shuffle,
  }[mode];
  const nextMode = modes[(modes.indexOf(mode) + 1) % modes.length];

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size={size}
          className={cn(mode !== "sequential" && "text-primary", className)}
          disabled={actions.busy}
          aria-label={modeLabel}
          onClick={() =>
            void actions.run(() =>
              controlMusic({ type: "mode", value: nextMode }),
            )
          }
        >
          <ModeIcon aria-hidden />
        </Button>
      </TooltipTrigger>
      <TooltipContent>{modeLabel}</TooltipContent>
    </Tooltip>
  );
}

function PlaybackTimeline() {
  const { t } = useLingui();
  const currentId = useMusicSession((store) => store.snapshot.currentId);
  const progress = useMusicSession((store) => store.playbackProgress);
  const [scrub, setScrub] = useState<number | null>(null);
  const [showRemaining, setShowRemaining] = useState(false);
  const seekingRef = useRef(false);
  const pendingSeekRef = useRef<number | null>(null);
  const max = progress.duration > 0 ? progress.duration : 1;
  const rawCurrent = scrub ?? progress.position;
  const current = Math.min(Math.max(0, rawCurrent), max);
  const remaining = Math.max(0, progress.duration - current);

  // 独立尾部合并 seek 队列：快速点击或拖动进度条时不被其他操作互斥吞掉，
  // 并保持 scrub 预览直到最后一次 seek 确认写回 snapshot。
  async function commitSeek(target: number) {
    const clamped = Math.min(Math.max(0, target), progress.duration || 0);
    setScrub(clamped);
    pendingSeekRef.current = clamped;
    if (seekingRef.current) return;
    seekingRef.current = true;
    try {
      while (pendingSeekRef.current !== null) {
        const next = pendingSeekRef.current;
        pendingSeekRef.current = null;
        await controlMusic({ type: "seek", value: next });
      }
    } catch (error) {
      toast.error(describeError(error, t));
    } finally {
      seekingRef.current = false;
      setScrub(null);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <Slider
        aria-label={t({ message: "播放进度", comment: "音乐歌曲时间轴" })}
        min={0}
        max={max}
        step={0.1}
        value={[current]}
        disabled={!currentId || !progress.duration}
        onValueChange={([value = 0]) => setScrub(value)}
        onValueCommit={([value = 0]) => {
          void commitSeek(value);
        }}
      />
      <div className="text-muted-foreground flex items-center justify-between font-mono text-xs tabular-nums">
        <span>{timestamp(current)}</span>
        <button
          type="button"
          onClick={() => setShowRemaining((value) => !value)}
          className="hover:text-foreground -mr-1.5 min-h-8 cursor-pointer rounded px-1.5 transition-colors md:mr-0 md:min-h-0 md:px-0"
          aria-label={t({ message: "切换剩余时长显示" })}
        >
          {showRemaining && progress.duration > 0
            ? `-${timestamp(remaining)}`
            : timestamp(progress.duration)}
        </button>
      </div>
    </div>
  );
}

export default function PlayerControls({
  compact = false,
  trailing,
}: {
  compact?: boolean;
  trailing?: ReactNode;
}) {
  const { t } = useLingui();
  const state = useMusicSession((store) => store.snapshot);
  const actions = useMusicActions();
  const intent = currentPlaybackIntent(state.status);
  const disabled = !state.currentId || actions.busy;
  const prevLabel = t({ message: "上一首", comment: "播放上一首歌曲" });
  const nextLabel = t({ message: "下一首", comment: "播放下一首歌曲" });
  const playLabel = t(playbackLabels[intent]);

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {!compact ? <PlaybackTimeline key={state.currentId} /> : null}
      <div
        className={
          compact
            ? "flex shrink-0 items-center gap-0.5"
            : "grid grid-cols-[minmax(0,1fr)_auto_auto_auto_minmax(0,1fr)] items-center gap-2"
        }
      >
        {!compact ? (
          <div className="flex justify-start">
            <PlayModeButton />
          </div>
        ) : null}
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size={compact ? "icon-sm" : "icon"}
              disabled={disabled}
              aria-label={prevLabel}
              onClick={() =>
                void actions.run(() => controlMusic({ type: "previous" }))
              }
            >
              <SkipBack aria-hidden />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{prevLabel}</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant={compact ? "soft" : "default"}
              size={compact ? "icon-sm" : "icon-lg"}
              className={cn(
                !compact && "size-12 rounded-full shadow-xs md:size-11",
                compact && "rounded-full",
              )}
              disabled={disabled}
              aria-label={playLabel}
              onClick={() =>
                void actions.run(() =>
                  controlMusic({
                    type: intent === "pause" ? "pause" : "play",
                  }),
                )
              }
            >
              {state.status === "loading" ? (
                <Spinner className={cn(!compact && "size-5")} />
              ) : intent === "pause" ? (
                <Pause aria-hidden className={cn(!compact && "size-5")} />
              ) : intent === "retry" || intent === "replay" ? (
                <RotateCcw aria-hidden className={cn(!compact && "size-5")} />
              ) : (
                <Play
                  aria-hidden
                  className={cn("translate-x-px", !compact && "size-5")}
                />
              )}
            </Button>
          </TooltipTrigger>
          <TooltipContent>{playLabel}</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size={compact ? "icon-sm" : "icon"}
              disabled={disabled}
              aria-label={nextLabel}
              onClick={() =>
                void actions.run(() => controlMusic({ type: "next" }))
              }
            >
              <SkipForward aria-hidden />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{nextLabel}</TooltipContent>
        </Tooltip>

        {!compact ? <div className="flex justify-end">{trailing}</div> : null}
      </div>
    </div>
  );
}
