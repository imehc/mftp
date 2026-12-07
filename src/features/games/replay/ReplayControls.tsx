import { useLingui } from "@lingui/react/macro";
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
import { TOUCH_TARGET_CLASS } from "~/lib/touch";

import type { ReplayController } from "./controller";
import { formatReplayTime } from "./timing";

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
      className="border-border bg-background app-scroll-safe-end grid shrink-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 border-t px-3 py-2 md:px-4"
      data-replay-controls
    >
      <div className="col-start-1 row-start-1 flex min-w-0 items-center gap-3 md:col-span-2">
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
          className="text-muted-foreground shrink-0 text-xs tabular-nums"
          aria-live="off"
        >
          {elapsedTime} / {totalTime}
        </span>
      </div>
      <div
        className="col-span-2 col-start-1 row-start-2 flex items-center justify-center md:col-span-1 md:justify-start md:gap-1"
        data-replay-transport
      >
        {controls.map(({ icon: Icon, label, disabled, action }, index) => (
          <Button
            key={index}
            variant={index === 2 ? "secondary" : "ghost"}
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
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            className="col-start-2 row-start-1 w-12 tabular-nums md:row-start-2"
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
              <DropdownMenuRadioItem
                key={speed}
                value={String(speed)}
                className={TOUCH_TARGET_CLASS}
              >
                {speed}×
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
