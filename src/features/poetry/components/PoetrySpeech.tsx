import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import {
  CircleAlert,
  LoaderCircle,
  Pause,
  Play,
  Settings2,
  Square,
  Volume2,
} from "lucide-react";
import { useId, useState } from "react";

import { ActionGroup, ActionGroupItem } from "~/components/ui/action-group";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
import {
  DialogLayoutBody,
  DialogLayoutContent,
  DialogLayoutFooter,
  DialogLayoutHeader,
} from "~/components/ui/dialog-layout";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "~/components/ui/popover";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { MaterialPaintBoundary } from "~/components/workbench/MaterialPaintBoundary";
import { describeError } from "~/lib/errors";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import type { usePoetrySpeech } from "../hooks/use-poetry-speech";
import { usePoetryLiquid } from "../poetry-material";
import type { PoetrySpeechDocument } from "../speech-document";
import { usePoetryStore } from "../store/poetry-store";
import {
  SpeechPreviewFooter,
  SpeechSettingsBody,
} from "./PoetrySpeechSettings";

export default function PoetrySpeech({
  speech,
  text,
  onSettingsOpenChange,
}: {
  speech: ReturnType<typeof usePoetrySpeech>;
  text: PoetrySpeechDocument;
  onSettingsOpenChange: (open: boolean) => void;
}) {
  const { t } = useLingui();
  const desktop = useDesktopLayout();
  const liquid = usePoetryLiquid();
  const Group = liquid ? ActionGroup : "div";
  const Control = liquid ? ActionGroupItem : Button;
  const voicePreference = usePoetryStore((state) => state.speechVoiceId);
  const ratePreference = usePoetryStore((state) => state.speechRate);
  const setVoice = usePoetryStore((state) => state.setSpeechVoiceId);
  const setRate = usePoetryStore((state) => state.setSpeechRate);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [preview, setPreview] = useState(false);
  const voiceLabel = useId();
  const rateLabel = useId();
  const titleId = useId();
  const descId = useId();

  const voices =
    speech.catalog?.voices.filter((voice) =>
      /^(zh|cmn|yue)(-|$)/i.test(voice.language),
    ) ?? [];
  const selected =
    voices.find((voice) => voice.id === voicePreference) ??
    voices.find((voice) => voice.language === "zh-CN") ??
    voices[0];
  const rate = Number.isFinite(ratePreference)
    ? Math.min(1.5, Math.max(0.5, ratePreference))
    : 0.9;
  const segments = text.segments.map((segment) => segment.text);
  const phase = speech.snapshot?.phase;
  const playing = phase === "speaking";
  const paused = phase === "paused";
  const active =
    playing || paused || phase === "preparing" || phase === "stopping";
  const waiting = speech.busy || phase === "preparing" || phase === "stopping";
  const previewActive = preview && active;
  const paragraph = (speech.snapshot?.segmentIndex ?? 0) + 1;
  const paragraphCount = speech.snapshot?.segmentCount ?? 0;

  const settingsLabel = t({
    message: "朗读设置",
    comment: "古诗词系统朗读的音色和语速设置入口",
  });
  const playbackLabel = playing
    ? t({ message: "暂停朗读", comment: "暂停当前诗词朗读" })
    : paused
      ? t({ message: "继续朗读", comment: "从暂停位置继续播放诗词" })
      : t({
          message: "朗读原文",
          comment: "使用系统语音朗读当前诗词原文",
        });
  const stopLabel = t({
    message: "停止朗读",
    comment: "结束当前诗词朗读或音色试听",
  });

  function start(isPreview: boolean) {
    setPreview(isPreview);
    void speech.run((session) =>
      session.start({
        segments: isPreview ? segments.slice(0, text.previewCount) : segments,
        voiceId: selected?.id ?? null,
        rate,
      }),
    );
  }

  function handleSettingsOpenChange(open: boolean) {
    setSettingsOpen(open);
    onSettingsOpenChange(open);
    if (!open && preview && active) {
      void speech.run((session) => session.control("stop"));
    }
  }

  if (speech.catalog?.available === false) return null;

  const previewDisabled = previewActive
    ? speech.busy
    : !speech.ready || !selected || !segments.length || waiting;

  const settingsBody = (
    <SpeechSettingsBody
      voices={voices}
      selected={selected}
      rate={rate}
      voiceLabel={voiceLabel}
      rateLabel={rateLabel}
      catalogLoaded={speech.catalog !== null}
      error={speech.error}
      busy={speech.busy}
      refreshing={Boolean(speech.refreshing)}
      onSelectVoice={setVoice}
      onSelectRate={setRate}
      onRefresh={() => void speech.refresh()}
    />
  );

  const previewFooter = (
    <SpeechPreviewFooter
      selected={selected}
      rate={rate}
      previewActive={previewActive}
      phase={phase}
      disabled={previewDisabled}
      onTogglePreview={() => {
        if (previewActive) {
          void speech.run((session) => session.control("stop"));
        } else {
          start(true);
        }
      }}
    />
  );

  const settingsTriggerButton = (
    <Control
      type="button"
      variant="ghost"
      size="icon-xs"
      aria-label={settingsLabel}
      className={cn(
        settingsOpen
          ? "bg-background/85 text-foreground shadow-2xs"
          : "text-muted-foreground hover:text-foreground",
      )}
    >
      <Settings2 aria-hidden />
    </Control>
  );

  return (
    <div className="inline-flex shrink-0 items-center font-sans">
      {/* 单行一体化朗读胶囊：不加 overflow-hidden，以免裁切移动触控伪元素热区。 */}
      <Group
        aria-label={liquid ? playbackLabel : undefined}
        className={
          liquid
            ? undefined
            : cn(
                "inline-flex min-h-7 items-center gap-0.5 rounded-lg border px-0.5 transition-colors duration-150 motion-reduce:transition-none md:h-7",
                playing || phase === "preparing"
                  ? "border-primary/25 bg-accent-soft/75"
                  : active
                    ? "border-border/80 bg-muted/55"
                    : "border-border/70 bg-muted/35",
              )
        }
      >
        <Tooltip liquidMode="essential">
          <TooltipTrigger asChild>
            <Control
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={playbackLabel}
              disabled={
                !speech.ready || !selected || !segments.length || waiting
              }
              className={cn(playing && "text-primary hover:text-primary")}
              onClick={() => {
                if (playing)
                  void speech.run((session) => session.control("pause"));
                else if (paused)
                  void speech.run((session) => session.control("resume"));
                else start(false);
              }}
            >
              {waiting ? (
                <LoaderCircle
                  className="motion-safe:animate-spin"
                  aria-hidden
                />
              ) : playing ? (
                <Pause aria-hidden />
              ) : paused ? (
                <Play aria-hidden />
              ) : (
                <Volume2 aria-hidden />
              )}
            </Control>
          </TooltipTrigger>
          <TooltipContent>{playbackLabel}</TooltipContent>
        </Tooltip>

        {active && !preview && paragraphCount > 0 ? (
          <span
            className="text-foreground/85 inline-flex items-center gap-1 px-1 font-mono text-[11px] font-medium tabular-nums select-none"
            aria-hidden
          >
            <span
              className={cn(
                "size-1.5 rounded-full",
                playing
                  ? "bg-primary motion-safe:animate-pulse"
                  : "bg-muted-foreground/50",
              )}
            />
            {paragraph}/{paragraphCount}
          </span>
        ) : null}

        {active ? (
          <Tooltip liquidMode="essential">
            <TooltipTrigger asChild>
              <Control
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={stopLabel}
                disabled={speech.busy}
                onClick={() =>
                  void speech.run((session) => session.control("stop"))
                }
              >
                <Square aria-hidden />
              </Control>
            </TooltipTrigger>
            <TooltipContent>{stopLabel}</TooltipContent>
          </Tooltip>
        ) : null}

        {speech.error && !settingsOpen ? (
          <Tooltip liquidMode="essential">
            <TooltipTrigger asChild>
              <Control
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={describeError(speech.error, t)}
                className="text-destructive hover:text-destructive"
                onClick={() => handleSettingsOpenChange(true)}
              >
                <CircleAlert aria-hidden />
              </Control>
            </TooltipTrigger>
            <TooltipContent>{describeError(speech.error, t)}</TooltipContent>
          </Tooltip>
        ) : null}

        <span aria-hidden className="bg-border/80 mx-0.5 h-3.5 w-px shrink-0" />

        {desktop ? (
          <Popover
            modal={false}
            open={settingsOpen}
            onOpenChange={handleSettingsOpenChange}
          >
            <Tooltip liquidMode="essential">
              <TooltipTrigger asChild>
                <PopoverTrigger asChild>{settingsTriggerButton}</PopoverTrigger>
              </TooltipTrigger>
              <TooltipContent>{settingsLabel}</TooltipContent>
            </Tooltip>
            <PopoverContent
              align="end"
              sideOffset={6}
              collisionPadding={12}
              aria-labelledby={titleId}
              aria-describedby={descId}
              className="w-80 max-w-[calc(100vw-2rem)] gap-0 overflow-hidden rounded-xl p-0 font-sans"
            >
              <MaterialPaintBoundary
                generation="poetry-speech-settings"
                shellSelector="[data-poetry-popup-content]"
                regionSelector="[data-poetry-popup-content]"
              >
                <div
                  data-glass-list={liquid ? "" : undefined}
                  data-poetry-popup-content=""
                  data-material-paint-region={liquid ? "" : undefined}
                  className={
                    liquid
                      ? "flex max-h-(--radix-popover-content-available-height) flex-col overflow-y-auto"
                      : "contents"
                  }
                >
                  <PopoverHeader className="border-border/80 gap-1 border-b px-3.5 py-2.5">
                    <PopoverTitle
                      id={titleId}
                      className="text-xs font-semibold"
                    >
                      {settingsLabel}
                    </PopoverTitle>
                    <PopoverDescription
                      id={descId}
                      className="text-muted-foreground text-xs leading-relaxed"
                    >
                      <Trans>
                        音色和语速将在下次朗读时使用。试听会替换当前朗读。
                      </Trans>
                    </PopoverDescription>
                  </PopoverHeader>
                  <div
                    className={
                      liquid
                        ? "px-3.5 py-3"
                        : "max-h-[min(24rem,var(--radix-popover-content-available-height))] overflow-y-auto px-3.5 py-3"
                    }
                  >
                    {settingsBody}
                  </div>
                  <div
                    className={
                      liquid
                        ? "flex items-center justify-between gap-2 px-3.5 pb-3"
                        : "border-border/80 bg-canvas/55 flex items-center justify-between gap-2 border-t px-3.5 py-2.5"
                    }
                  >
                    {previewFooter}
                  </div>
                </div>
              </MaterialPaintBoundary>
            </PopoverContent>
          </Popover>
        ) : (
          <Dialog open={settingsOpen} onOpenChange={handleSettingsOpenChange}>
            <Tooltip liquidMode="essential">
              <TooltipTrigger asChild>
                <DialogTrigger asChild>{settingsTriggerButton}</DialogTrigger>
              </TooltipTrigger>
              <TooltipContent>{settingsLabel}</TooltipContent>
            </Tooltip>
            <DialogLayoutContent
              placement="responsive-sheet"
              className="md:max-w-sm"
              showCloseButton={false}
            >
              <DialogLayoutHeader showCloseButton>
                <DialogTitle>{settingsLabel}</DialogTitle>
                <DialogDescription>
                  <Trans>
                    音色和语速将在下次朗读时使用。试听会替换当前朗读。
                  </Trans>
                </DialogDescription>
              </DialogLayoutHeader>
              <DialogLayoutBody>{settingsBody}</DialogLayoutBody>
              <DialogLayoutFooter
                surface="muted"
                className="flex-row items-center justify-between gap-2 max-md:[&>button]:flex-none"
              >
                {previewFooter}
              </DialogLayoutFooter>
            </DialogLayoutContent>
          </Dialog>
        )}
      </Group>

      {active ? (
        <p className="sr-only" role="status">
          {phase === "preparing" ? (
            <Trans>正在准备朗读</Trans>
          ) : phase === "stopping" ? (
            <Trans>正在停止朗读</Trans>
          ) : paused ? (
            <Trans comment="诗词朗读或试听已暂停">朗读已暂停</Trans>
          ) : preview ? (
            <Trans comment="当前播放是音色样本">正在试听</Trans>
          ) : (
            <Trans comment="当前朗读段落与整首诗的总段数">
              第 {paragraph} / {paragraphCount} 段
            </Trans>
          )}
        </p>
      ) : null}
    </div>
  );
}
