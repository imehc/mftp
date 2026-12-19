import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { Volume1, Volume2, VolumeX } from "lucide-react";
import { m } from "motion/react";
import { useId, useRef, useState } from "react";

import { Button } from "~/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from "~/components/ui/popover";
import { Slider } from "~/components/ui/slider";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { INDICATOR_SPRING } from "~/lib/motion";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import { controlMusic, useMusicSession } from "../session";
import { useMusicActions } from "../tracks/use-music-actions";

const VOLUME_PRESETS = [0, 0.25, 0.5, 1] as const;

function VolumeIcon({ value }: { value: number }) {
  if (value <= 0.001) return <VolumeX aria-hidden />;
  if (value < 0.5) return <Volume1 aria-hidden />;
  return <Volume2 aria-hidden />;
}

export default function VolumeControl({
  presentation = "auto",
  size = "icon-sm",
}: {
  presentation?: "auto" | "inline" | "popover";
  size?: "icon-xs" | "icon-sm";
}) {
  const { t } = useLingui();
  const volume = useMusicSession((store) => store.snapshot.volume ?? 1);
  const [draft, setDraft] = useState<number | null>(null);
  const previous = useRef(0.8);
  const actions = useMusicActions();
  const desktop = useDesktopLayout();
  const titleId = useId();
  const value = draft ?? volume;
  const percent = Math.round(value * 100);
  const isInline =
    presentation === "inline" || (presentation === "auto" && desktop);

  function change(next: number) {
    const clamped = Math.min(1, Math.max(0, Math.round(next * 100) / 100));
    if (volume > 0 && clamped === 0) previous.current = volume;
    void actions
      .run(() => controlMusic({ type: "volume", value: clamped }))
      .finally(() => setDraft(null));
  }

  const muteLabel =
    value <= 0.001
      ? t({ message: "取消静音", comment: "恢复音乐音量" })
      : t({ message: "静音", comment: "将音乐音量设为零" });

  if (isInline) {
    return (
      <div className="flex w-full max-w-40 min-w-0 items-center gap-1.5">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size={size}
              disabled={actions.busy}
              aria-label={muteLabel}
              onClick={() => change(value <= 0.001 ? previous.current : 0)}
            >
              <VolumeIcon value={value} />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{muteLabel}</TooltipContent>
        </Tooltip>
        <Slider
          className="min-w-0 flex-1"
          aria-label={t({ message: "音量" })}
          aria-valuetext={`${percent}%`}
          min={0}
          max={1}
          step={0.01}
          value={[value]}
          disabled={actions.busy}
          onValueChange={([next = 0]) => setDraft(next)}
          onValueCommit={([next = 0]) => change(next)}
        />
        <span className="text-muted-foreground w-8 shrink-0 text-right font-mono text-[11px] tabular-nums">
          {percent}%
        </span>
      </div>
    );
  }

  return (
    <Popover>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size={size}
              aria-label={t({ message: "音量", comment: "打开音乐音量控制" })}
            >
              <VolumeIcon value={value} />
            </Button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>{`${t({ message: "音量" })} · ${percent}%`}</TooltipContent>
      </Tooltip>
      <PopoverContent
        side="top"
        align="end"
        sideOffset={8}
        collisionPadding={12}
        aria-labelledby={titleId}
        className="w-64 max-w-[calc(100vw-2rem)] gap-0 overflow-hidden rounded-xl p-0 font-sans"
      >
        <div className="divide-border/75 divide-y">
          <div className="flex min-h-10 items-center justify-between gap-2 px-3.5 py-2">
            <PopoverTitle id={titleId} className="text-xs font-semibold">
              <Trans>音量</Trans>
            </PopoverTitle>
            <div className="flex items-center gap-1.5">
              <span className="bg-muted/60 text-foreground rounded px-1.5 py-0.5 font-mono text-xs font-medium tabular-nums">
                {percent}%
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                disabled={actions.busy}
                aria-label={muteLabel}
                title={muteLabel}
                onClick={() => change(value <= 0.001 ? previous.current : 0)}
              >
                <VolumeIcon value={value} />
              </Button>
            </div>
          </div>

          <div className="flex flex-col gap-3 px-3.5 py-3">
            <div
              role="group"
              aria-labelledby={titleId}
              className="border-border/80 bg-muted/35 grid grid-cols-4 gap-0.5 rounded-lg border p-0.5"
            >
              {VOLUME_PRESETS.map((preset) => {
                const active = Math.abs(value - preset) < 0.015;
                return (
                  <button
                    key={preset}
                    type="button"
                    disabled={actions.busy}
                    aria-pressed={active}
                    onClick={() => change(preset)}
                    className={cn(
                      "focus-visible:ring-ring relative isolate flex min-h-10 cursor-pointer items-center justify-center rounded-md font-mono text-xs tabular-nums transition-colors outline-none [-webkit-tap-highlight-color:transparent] focus-visible:ring-2 motion-reduce:transition-none md:min-h-7",
                      active
                        ? "text-foreground font-medium"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {active ? (
                      <m.span
                        layoutId={`${titleId}-preset`}
                        transition={INDICATOR_SPRING}
                        aria-hidden
                        className="bg-surface pointer-events-none absolute inset-0 -z-10 rounded-[inherit] shadow-xs"
                      />
                    ) : null}
                    {Math.round(preset * 100)}%
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col gap-1.5">
              <Slider
                aria-labelledby={titleId}
                aria-valuetext={`${percent}%`}
                min={0}
                max={1}
                step={0.01}
                value={[value]}
                disabled={actions.busy}
                onValueChange={([next = 0]) => setDraft(next)}
                onValueCommit={([next = 0]) => change(next)}
              />
              <div
                aria-hidden
                className="text-muted-foreground/75 flex justify-between font-mono text-[10px] tabular-nums"
              >
                <span>0%</span>
                <span>50%</span>
                <span>100%</span>
              </div>
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
