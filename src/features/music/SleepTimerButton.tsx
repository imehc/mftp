import { Trans, useLingui } from "@lingui/react/macro";
import { Check, Timer, X } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import type { MusicSleepTimerOption } from "~/bindings";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
import { ActionListSheetContent } from "~/components/ui/dialog-layout";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import { controlMusic, timestamp, useMusicSession } from "./session";
import { useMusicActions } from "./use-music-actions";

const PRESET_MINUTES = [15, 30, 45, 60] as const;

export default function SleepTimerButton() {
  const { t } = useLingui();
  const desktop = useDesktopLayout();
  const actions = useMusicActions();
  const timer = useMusicSession((state) => state.snapshot.sleepTimer);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);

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
    setSheetOpen(false);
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

  const options: {
    key: string;
    label: string;
    active: boolean;
    option: MusicSleepTimerOption;
  }[] = [
    ...PRESET_MINUTES.map((minutes) => ({
      key: `m-${minutes}`,
      label: t({
        message: `${minutes} 分钟`,
        comment: "睡眠定时选项，minutes 是分钟数",
      }),
      active: false,
      option: { type: "minutes", minutes } as const,
    })),
    {
      key: "afterTrack",
      label: t({
        message: "播完当前歌曲后停止",
        comment: "睡眠定时选项：播完当前曲目后暂停",
      }),
      active: timer?.type === "afterTrack",
      option: { type: "afterTrack" },
    },
  ];

  const activeBadge =
    timer?.type === "afterTrack"
      ? t({ message: "播完本首", comment: "睡眠定时已开启播完本首的简短状态" })
      : activeRemaining !== null
        ? timestamp(activeRemaining)
        : null;

  const trigger = (
    <Button
      variant={timer ? "secondary" : "ghost"}
      size={activeBadge ? "sm" : "icon-sm"}
      disabled={actions.busy}
      aria-label={t({
        message: "定时停止",
        comment: "音乐睡眠定时器菜单入口",
      })}
    >
      <Timer data-icon={activeBadge ? "inline-start" : undefined} />
      {activeBadge ? (
        <span className="text-xs tabular-nums">{activeBadge}</span>
      ) : null}
    </Button>
  );

  if (desktop) {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="ui-density-adaptive">
          <DropdownMenuGroup>
            {options.map(({ key, label, active, option }) => (
              <DropdownMenuItem
                key={key}
                disabled={actions.busy}
                onSelect={() => void select(option)}
              >
                <span className="flex-1">{label}</span>
                {active ? <Check aria-hidden /> : null}
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
          {timer ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                disabled={actions.busy}
                variant="destructive"
                onSelect={() => void select({ type: "off" })}
              >
                <X />
                <Trans>关闭定时</Trans>
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  return (
    <Dialog open={sheetOpen} onOpenChange={setSheetOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <ActionListSheetContent
        header={
          <>
            <DialogTitle>
              <Trans>定时停止</Trans>
            </DialogTitle>
            {activeBadge ? (
              <DialogDescription className="tabular-nums">
                {activeBadge}
              </DialogDescription>
            ) : null}
          </>
        }
      >
        {options.map(({ key, label, active, option }) => (
          <Button
            key={key}
            type="button"
            density="row"
            variant="ghost"
            disabled={actions.busy}
            className="justify-between"
            onClick={() => void select(option)}
          >
            <span>{label}</span>
            {active ? <Check aria-hidden /> : null}
          </Button>
        ))}
        {timer ? (
          <Button
            type="button"
            density="row"
            variant="destructive"
            disabled={actions.busy}
            onClick={() => void select({ type: "off" })}
          >
            <X />
            <Trans>关闭定时</Trans>
          </Button>
        ) : null}
      </ActionListSheetContent>
    </Dialog>
  );
}
