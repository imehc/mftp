import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { Check, Timer, X } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { toast } from "sonner";

import type { MusicSleepTimerOption } from "~/bindings";
import { Button } from "~/components/ui/button";
import { Dialog, DialogTitle, DialogTrigger } from "~/components/ui/dialog";
import {
  DialogLayoutBody,
  DialogLayoutContent,
  DialogLayoutFooter,
  DialogLayoutHeader,
} from "~/components/ui/dialog-layout";
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from "~/components/ui/popover";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import { controlMusic, timestamp, useMusicSession } from "../session";
import { useMusicActions } from "../tracks/use-music-actions";

const PRESET_MINUTES = [15, 30, 45, 60] as const;

function SleepTimerBody({
  activeAfterTrack,
  busy,
  onSelect,
}: {
  activeAfterTrack: boolean;
  busy: boolean;
  onSelect: (option: MusicSleepTimerOption) => void;
}) {
  const { t } = useLingui();
  const groupId = useId();
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        <span
          id={groupId}
          className="text-muted-foreground text-xs font-medium"
        >
          <Trans comment="音乐定时停止的倒计时预设标题">倒计时暂停</Trans>
        </span>
        <div
          role="group"
          aria-labelledby={groupId}
          className="border-border/80 bg-muted/35 grid grid-cols-4 gap-0.5 rounded-lg border p-0.5"
        >
          {PRESET_MINUTES.map((minutes) => (
            <button
              key={minutes}
              type="button"
              disabled={busy}
              onClick={() => onSelect({ type: "minutes", minutes })}
              className="focus-visible:ring-ring text-muted-foreground hover:bg-surface hover:text-foreground flex min-h-10 cursor-pointer items-center justify-center rounded-md px-1 font-mono text-xs tabular-nums transition-colors outline-none [-webkit-tap-highlight-color:transparent] focus-visible:ring-2 motion-reduce:transition-none md:min-h-7.5"
            >
              {t({
                message: `${minutes} 分钟`,
                comment: "睡眠定时选项，minutes 是分钟数",
              })}
            </button>
          ))}
        </div>
      </div>

      <button
        type="button"
        disabled={busy}
        aria-pressed={activeAfterTrack}
        onClick={() => onSelect({ type: "afterTrack" })}
        className={cn(
          "border-border/80 focus-visible:ring-ring flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-sm transition-colors outline-none [-webkit-tap-highlight-color:transparent] focus-visible:ring-2 motion-reduce:transition-none md:min-h-9 md:text-xs",
          activeAfterTrack
            ? "border-primary/30 bg-accent-soft/75 text-primary font-medium"
            : "bg-muted/35 text-foreground hover:bg-accent/55",
        )}
      >
        <span>
          <Trans comment="睡眠定时选项：播完当前曲目后暂停">
            播完当前歌曲后停止
          </Trans>
        </span>
        {activeAfterTrack ? <Check className="size-3.5 shrink-0" /> : null}
      </button>
    </div>
  );
}

export default function SleepTimerButton({
  size = "icon-sm",
}: {
  size?: "icon-xs" | "icon-sm";
}) {
  const { t } = useLingui();
  const desktop = useDesktopLayout();
  const actions = useMusicActions();
  const timer = useMusicSession((state) => state.snapshot.sleepTimer);
  const [open, setOpen] = useState(false);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const titleId = useId();

  const endsAtMs = timer?.type === "until" ? timer.endsAtMs : null;

  useEffect(() => {
    if (endsAtMs === null) return;

    const tick = () => {
      setRemainingSeconds(
        Math.max(0, Math.ceil((endsAtMs - Date.now()) / 1000)),
      );
    };

    const initial = window.setTimeout(tick, 0);
    const interval = window.setInterval(tick, 1000);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(interval);
    };
  }, [endsAtMs]);

  const activeRemaining = endsAtMs !== null ? remainingSeconds : null;

  async function select(option: MusicSleepTimerOption) {
    const ok = await actions.run(() =>
      controlMusic({ type: "sleepTimer", value: option }),
    );
    if (!ok) return;
    setOpen(false);
    if (option.type === "off") {
      toast.success(
        t({ message: "已关闭定时停止", comment: "关闭音乐睡眠定时器的提示" }),
      );
    } else if (option.type === "afterTrack") {
      toast.success(
        t({
          message: "将在播完当前歌曲后停止",
          comment: "设置播完当前歌曲后停止的提示",
        }),
      );
    } else {
      const minutes = option.minutes;
      toast.success(
        t({
          message: `${minutes} 分钟后自动暂停`,
          comment: "设置倒计时睡眠定时器的提示",
        }),
      );
    }
  }

  const activeBadge =
    timer?.type === "afterTrack"
      ? t({ message: "播完本首", comment: "睡眠定时已开启播完本首的简短状态" })
      : activeRemaining !== null
        ? timestamp(activeRemaining)
        : null;

  const label = t({
    message: "定时停止",
    comment: "音乐睡眠定时器菜单入口",
  });

  const trigger = (
    <Button
      type="button"
      variant={timer ? "soft" : "ghost"}
      size={activeBadge ? (size === "icon-xs" ? "xs" : "sm") : size}
      disabled={actions.busy}
      aria-label={label}
      className={cn(timer && "border-primary/25 border")}
    >
      <Timer
        aria-hidden
        className="size-4"
        data-icon={activeBadge ? "inline-start" : undefined}
      />
      {activeBadge ? (
        <span className="font-mono text-xs tabular-nums">{activeBadge}</span>
      ) : null}
    </Button>
  );

  const statusPill = activeBadge ? (
    <span className="bg-accent-soft text-primary inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums">
      <span
        aria-hidden
        className="bg-primary size-1.5 rounded-full motion-safe:animate-pulse"
      />
      {activeBadge}
    </span>
  ) : null;

  const body = (
    <SleepTimerBody
      activeAfterTrack={timer?.type === "afterTrack"}
      busy={actions.busy}
      onSelect={(option) => void select(option)}
    />
  );

  if (desktop) {
    return (
      <Popover open={open} onOpenChange={setOpen}>
        <Tooltip>
          <TooltipTrigger asChild>
            <PopoverTrigger asChild>{trigger}</PopoverTrigger>
          </TooltipTrigger>
          <TooltipContent>
            {activeBadge ? `${label} · ${activeBadge}` : label}
          </TooltipContent>
        </Tooltip>
        <PopoverContent
          align="end"
          sideOffset={8}
          collisionPadding={12}
          aria-labelledby={titleId}
          className="w-76 max-w-[calc(100vw-2rem)] gap-0 overflow-hidden rounded-xl p-0 font-sans"
        >
          <div className="divide-border/75 divide-y">
            <div className="flex min-h-10 items-center justify-between gap-2 px-3.5 py-2">
              <PopoverTitle id={titleId} className="text-xs font-semibold">
                <Trans>定时停止</Trans>
              </PopoverTitle>
              {statusPill}
            </div>
            <div className="px-3.5 py-3">{body}</div>
            {timer ? (
              <div className="bg-canvas/55 flex items-center justify-between gap-2 px-3.5 py-2.5">
                <span className="text-muted-foreground truncate text-xs tabular-nums">
                  {activeBadge}
                </span>
                <Button
                  type="button"
                  variant="destructive"
                  size="xs"
                  disabled={actions.busy}
                  onClick={() => void select({ type: "off" })}
                >
                  <X data-icon="inline-start" aria-hidden />
                  <Trans>关闭定时</Trans>
                </Button>
              </div>
            ) : null}
          </div>
        </PopoverContent>
      </Popover>
    );
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogLayoutContent
        placement="responsive-sheet"
        className="md:max-w-sm"
        showCloseButton={false}
      >
        <DialogLayoutHeader showCloseButton>
          <div className="flex items-center gap-2">
            <DialogTitle>
              <Trans>定时停止</Trans>
            </DialogTitle>
            {statusPill}
          </div>
        </DialogLayoutHeader>
        <DialogLayoutBody>{body}</DialogLayoutBody>
        {timer ? (
          <DialogLayoutFooter
            surface="muted"
            className="flex-row items-center justify-between gap-2 max-md:[&>button]:flex-none"
          >
            <span className="text-muted-foreground truncate text-xs tabular-nums">
              {activeBadge}
            </span>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={actions.busy}
              onClick={() => void select({ type: "off" })}
            >
              <X data-icon="inline-start" aria-hidden />
              <Trans>关闭定时</Trans>
            </Button>
          </DialogLayoutFooter>
        ) : null}
      </DialogLayoutContent>
    </Dialog>
  );
}
