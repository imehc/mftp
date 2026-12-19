import { Trans, useLingui } from "@lingui/react/macro";
import {
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
} from "lucide-react";
import { useSyncExternalStore } from "react";

import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { Slider } from "~/components/ui/slider";

import type { ReplayController } from "../controller";
import { formatReplayTime } from "../timing";

/** 回放控制条：时间轴 + 步数/杆数进度 + 对称播控 + 倍速与快捷键微提示。 */
export function ReplayControls({
  controller,
}: {
  controller: ReplayController;
}) {
  const { t } = useLingui();
  const state = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
  );
  const last = controller.document.frames.length - 1;
  const stepIndex = state.index;
  const continuous = controller.document.gameId === "billiards";
  const position = controller.timeline.starts[state.index] + state.time;
  const total = controller.timeline.total;
  const elapsedTime = formatReplayTime(position);
  const totalTime = formatReplayTime(total);
  const speedLabel = t({
    message: "回放速度",
    comment: "自动播放的速度倍率",
  });
  const controls = [
    {
      icon: ChevronFirst,
      label: t({ message: "回到开局", comment: "回放控制，跳到初始局面" }),
      disabled: position === 0,
      action: () => controller.seek(0),
    },
    {
      icon: ChevronLeft,
      label: continuous
        ? t({ message: "上一杆", comment: "台球回放，按击球边界向前定位" })
        : t({
            message: "上一步",
            comment: "回放控制，查看前一个已确认局面",
          }),
      disabled: position === 0,
      action: () => controller.step(-1),
    },
    {
      icon: state.playing ? Pause : Play,
      label: state.playing
        ? t({ message: "暂停回放", comment: "暂停自动播放" })
        : t({ message: "播放回放", comment: "从当前局面开始自动播放" }),
      disabled: last === 0,
      action: controller.toggle,
    },
    {
      icon: ChevronRight,
      label: continuous
        ? t({ message: "下一杆", comment: "台球回放，按击球边界向后定位" })
        : t({
            message: "下一步",
            comment: "回放控制，查看下一个已确认局面",
          }),
      disabled: state.index === last,
      action: () => controller.step(1),
    },
    {
      icon: ChevronLast,
      label: t({
        message: "跳到终局",
        comment: "回放控制，显示已结束对局的最终局面",
      }),
      disabled: state.index === last,
      action: () => controller.seek(last),
    },
  ];
  return (
    <div
      className="border-border/80 bg-surface/95 flex shrink-0 flex-col gap-2 border-t px-3 pt-2.5 pb-[max(0.625rem,var(--safe-bottom,0px))] backdrop-blur-md md:px-4"
      data-replay-controls
    >
      <div className="mx-auto flex w-full max-w-4xl min-w-0 items-center gap-3">
        <Slider
          aria-label={t({
            message: "回放进度",
            comment: "按整场时间定位，包含真实操作间隔及台球杆内过程",
          })}
          min={0}
          max={Math.max(0.001, total)}
          step={0.001}
          value={[position]}
          disabled={!last || total === 0}
          aria-valuetext={t({
            message: `已播放 ${elapsedTime}，共 ${totalTime}`,
            comment: "回放进度读屏文本，时间格式为分:秒或时:分:秒",
          })}
          onValueChange={([value]) => {
            controller.seekTime(value);
          }}
        />
        <span
          className="text-muted-foreground shrink-0 font-mono text-xs tabular-nums"
          aria-live="off"
        >
          {elapsedTime} / {totalTime}
        </span>
      </div>

      <div className="mx-auto grid w-full max-w-4xl grid-cols-2 items-center gap-x-2 gap-y-1.5 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] md:gap-2">
        <div className="text-muted-foreground flex min-w-0 items-center gap-2 text-xs tabular-nums">
          <span className="bg-muted/55 rounded-md px-2 py-0.5 text-[11px] font-medium whitespace-nowrap">
            {continuous ? (
              <Trans comment="台球回放当前杆数与总杆数">
                第 {stepIndex} / {last} 杆
              </Trans>
            ) : (
              <Trans comment="棋类与谜题回放当前步数与总步数">
                第 {stepIndex} / {last} 步
              </Trans>
            )}
          </span>
          <span className="text-muted-foreground/70 hidden items-center gap-1 text-[11px] lg:inline-flex">
            <kbd className="border-border/70 bg-muted/40 rounded border px-1 font-mono text-[10px]">
              Space
            </kbd>
            <kbd className="border-border/70 bg-muted/40 rounded border px-1 font-mono text-[10px]">
              ←
            </kbd>
            <kbd className="border-border/70 bg-muted/40 rounded border px-1 font-mono text-[10px]">
              →
            </kbd>
          </span>
        </div>

        <div
          className="col-span-2 row-start-2 flex items-center justify-center gap-1 md:col-span-1 md:row-start-auto"
          data-replay-transport
        >
          {controls.map(({ icon: Icon, label, disabled, action }, index) => (
            <Button
              key={index}
              variant={index === 2 ? "soft" : "ghost"}
              size="icon-sm"
              title={label}
              aria-label={label}
              disabled={disabled}
              onClick={action}
            >
              <Icon />
            </Button>
          ))}
        </div>

        <div className="col-start-2 row-start-1 flex justify-end md:col-start-auto md:row-start-auto">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className="w-12 tabular-nums"
                aria-label={speedLabel}
                title={speedLabel}
              >
                {state.speed}×
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" side="top">
              <DropdownMenuRadioGroup
                value={String(state.speed)}
                onValueChange={(value) => controller.setSpeed(Number(value))}
                aria-label={speedLabel}
              >
                {[0.5, 1, 2, 4].map((speed) => (
                  <DropdownMenuRadioItem key={speed} value={String(speed)}>
                    {speed}×
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </div>
  );
}
