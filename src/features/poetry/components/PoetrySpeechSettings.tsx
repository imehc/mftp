import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { Headphones, LoaderCircle, RefreshCw, Square } from "lucide-react";
import { m } from "motion/react";
import { useId } from "react";

import type { SpeechVoice } from "~/bindings";
import { Button } from "~/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "~/components/ui/field";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Slider } from "~/components/ui/slider";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { InlineErrorBanner } from "~/components/workbench";
import { describeError } from "~/lib/errors";
import { INDICATOR_SPRING } from "~/lib/motion";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import { usePoetryLiquid } from "../poetry-material";

const SPEECH_RATE_PRESETS = [0.7, 0.9, 1.0, 1.2] as const;

function VoiceQualityPill() {
  return (
    <span className="bg-accent-soft text-primary shrink-0 rounded px-1.5 py-0.5 text-[10px] leading-none font-medium">
      <Trans comment="系统标记为增强或优质的语音音色">高质量</Trans>
    </span>
  );
}

/** 朗读设置主体：桌面 Popover 与移动 Sheet 共用同一份表单结构。 */
export function SpeechSettingsBody({
  voices,
  selected,
  rate,
  voiceLabel,
  rateLabel,
  catalogLoaded,
  error,
  busy,
  refreshing,
  onSelectVoice,
  onSelectRate,
  onRefresh,
}: {
  voices: SpeechVoice[];
  selected: SpeechVoice | undefined;
  rate: number;
  voiceLabel: string;
  rateLabel: string;
  catalogLoaded: boolean;
  error: unknown;
  busy: boolean;
  refreshing: boolean;
  onSelectVoice: (id: string) => void;
  onSelectRate: (rate: number) => void;
  onRefresh: () => void;
}) {
  const { t } = useLingui();
  const liquid = usePoetryLiquid();
  const rateIndicatorId = useId();
  const refreshLabel = t({
    message: "刷新音色",
    comment: "重新查询设备已安装的语音音色",
  });

  return (
    <FieldGroup density="compact" className="gap-4">
      <Field className="gap-2">
        <div className="flex items-center justify-between gap-2">
          <FieldLabel id={voiceLabel} className="text-muted-foreground text-xs">
            <Trans comment="系统语音合成使用的发声音色">音色</Trans>
          </FieldLabel>
          <Tooltip liquidMode="essential">
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant={liquid ? "outline" : "ghost"}
                size="icon-xs"
                disabled={busy}
                aria-label={refreshLabel}
                title={liquid ? undefined : refreshLabel}
                onClick={onRefresh}
                className="text-muted-foreground hover:text-foreground"
              >
                <RefreshCw
                  aria-hidden
                  className={cn(refreshing && "motion-safe:animate-spin")}
                />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{refreshLabel}</TooltipContent>
          </Tooltip>
        </div>

        {voices.length > 1 ? (
          <Select value={selected?.id ?? ""} onValueChange={onSelectVoice}>
            <SelectTrigger
              aria-labelledby={voiceLabel}
              className="border-border/80 bg-muted/35 h-8 w-full text-xs"
            >
              <SelectValue placeholder={t`没有可用的中文音色`} />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {voices.map((voice) => (
                  <SelectItem key={voice.id} value={voice.id}>
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate font-medium">{voice.name}</span>
                      <span className="text-muted-foreground shrink-0 font-mono text-[11px] tabular-nums">
                        {voice.language}
                      </span>
                      {voice.quality > 1 ? <VoiceQualityPill /> : null}
                    </span>
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        ) : voices.length === 1 && selected ? (
          /* 仅单个可用音色时渲染安静只读行，避免单选项假下拉。 */
          <div
            aria-labelledby={voiceLabel}
            className="border-border/80 bg-muted/35 flex h-8 items-center justify-between gap-2 rounded-lg border px-2.5 text-xs"
          >
            <span className="min-w-0 truncate font-medium">
              {selected.name}
            </span>
            <span className="flex shrink-0 items-center gap-1.5">
              <span className="text-muted-foreground font-mono text-[11px] tabular-nums">
                {selected.language}
              </span>
              {selected.quality > 1 ? <VoiceQualityPill /> : null}
            </span>
          </div>
        ) : catalogLoaded ? (
          <div className="border-border/80 bg-muted/35 flex flex-col items-start gap-2 rounded-lg border px-3 py-2.5 text-xs">
            <p className="text-muted-foreground leading-relaxed">
              <Trans>
                请在系统设置的辅助功能中下载中文语音，再刷新音色列表。
              </Trans>
            </p>
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={busy}
              onClick={onRefresh}
            >
              <RefreshCw
                data-icon="inline-start"
                aria-hidden
                className={cn(refreshing && "motion-safe:animate-spin")}
              />
              {refreshLabel}
            </Button>
          </div>
        ) : (
          <div className="border-border/80 bg-muted/35 text-muted-foreground flex h-8 items-center gap-2 rounded-lg border px-2.5 text-xs">
            <LoaderCircle
              aria-hidden
              className="size-3.5 motion-safe:animate-spin"
            />
            <Trans>加载中…</Trans>
          </div>
        )}
      </Field>

      <Field className="gap-2">
        <div className="flex items-center justify-between gap-2">
          <FieldLabel id={rateLabel} className="text-muted-foreground text-xs">
            <Trans comment="诗词朗读速度，相对于系统正常语速">语速</Trans>
          </FieldLabel>
          <span className="bg-muted/60 text-foreground rounded px-1.5 py-0.5 font-mono text-xs font-medium tabular-nums">
            {rate.toFixed(1)}×
          </span>
        </div>

        {liquid ? (
          <ToggleGroup
            type="single"
            variant="segmented"
            materialSize="sm"
            aria-labelledby={rateLabel}
            value={String(rate)}
            onValueChange={(value) => {
              if (value) onSelectRate(Number(value));
            }}
          >
            {SPEECH_RATE_PRESETS.map((preset) => (
              <ToggleGroupItem key={preset} value={String(preset)}>
                {preset.toFixed(1)}×
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        ) : (
          <div
            role="group"
            aria-labelledby={rateLabel}
            className="border-border/80 bg-muted/35 grid grid-cols-4 gap-0.5 rounded-lg border p-0.5"
          >
            {SPEECH_RATE_PRESETS.map((preset) => {
              const active = Math.abs(rate - preset) < 0.001;
              return (
                <button
                  key={preset}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelectRate(preset)}
                  className={cn(
                    "focus-visible:ring-ring relative isolate flex min-h-10 cursor-pointer items-center justify-center rounded-md font-mono text-xs tabular-nums transition-colors outline-none [-webkit-tap-highlight-color:transparent] focus-visible:ring-2 motion-reduce:transition-none md:min-h-7",
                    active
                      ? "text-foreground font-medium"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {active ? (
                    <m.span
                      layoutId={rateIndicatorId}
                      transition={INDICATOR_SPRING}
                      aria-hidden
                      className="bg-surface pointer-events-none absolute inset-0 -z-10 rounded-[inherit] shadow-xs"
                    />
                  ) : null}
                  {preset.toFixed(1)}×
                </button>
              );
            })}
          </div>
        )}

        <Slider
          materialVariant={liquid ? "glass" : undefined}
          value={[rate]}
          min={0.5}
          max={1.5}
          step={0.1}
          onValueChange={([value]) => onSelectRate(Math.round(value * 10) / 10)}
          aria-labelledby={rateLabel}
          aria-valuetext={`${rate.toFixed(1)}×`}
        />
        <div
          aria-hidden
          className="text-muted-foreground/75 flex justify-between font-mono text-[10px] tabular-nums"
        >
          <span>0.5×</span>
          <span>1.0×</span>
          <span>1.5×</span>
        </div>
      </Field>

      {error ? (
        <InlineErrorBanner
          action={
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={busy}
              onClick={onRefresh}
            >
              <Trans>重试</Trans>
            </Button>
          }
        >
          {describeError(error, t)}
        </InlineErrorBanner>
      ) : null}
    </FieldGroup>
  );
}

/** 朗读设置底栏：实时摘要 / 试听状态 + 一键试听/停止按钮。 */
export function SpeechPreviewFooter({
  selected,
  rate,
  previewActive,
  phase,
  disabled,
  onTogglePreview,
}: {
  selected: SpeechVoice | undefined;
  rate: number;
  previewActive: boolean;
  phase: string | undefined;
  disabled: boolean;
  onTogglePreview: () => void;
}) {
  const desktop = useDesktopLayout();
  return (
    <>
      <div className="text-muted-foreground flex min-w-0 flex-1 items-center gap-1.5 text-xs">
        {previewActive ? (
          <>
            <span
              aria-hidden
              className="bg-primary size-1.5 shrink-0 rounded-full motion-safe:animate-pulse"
            />
            <span className="text-foreground truncate font-medium">
              {phase === "preparing" ? (
                <Trans>正在准备朗读</Trans>
              ) : phase === "stopping" ? (
                <Trans>正在停止朗读</Trans>
              ) : (
                <Trans comment="当前播放是音色样本">正在试听</Trans>
              )}
            </span>
          </>
        ) : selected ? (
          <span className="truncate tabular-nums">
            {selected.name} · {rate.toFixed(1)}×
          </span>
        ) : (
          <span className="truncate">
            <Trans>没有可用的中文音色</Trans>
          </span>
        )}
      </div>

      <Button
        type="button"
        variant={previewActive ? "outline" : "soft"}
        size="sm"
        disabled={disabled}
        onClick={onTogglePreview}
        className="shrink-0"
      >
        {desktop ? (
          previewActive ? (
            <Square data-icon="inline-start" aria-hidden />
          ) : (
            <Headphones data-icon="inline-start" aria-hidden />
          )
        ) : null}
        {previewActive ? (
          <Trans comment="停止当前设置弹窗中的音色样本播放">停止试听</Trans>
        ) : (
          <Trans comment="用当前音色朗读题目、作者信息与诗词第一段作为样本">
            试听音色
          </Trans>
        )}
      </Button>
    </>
  );
}
