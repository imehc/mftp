import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { Columns2, RotateCcw, Rows2, Type } from "lucide-react";
import { m } from "motion/react";
import { useId } from "react";

import FixedToggleGroup from "~/components/FixedToggleGroup";
import { Button } from "~/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from "~/components/ui/popover";
import { Slider } from "~/components/ui/slider";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { useLiquidPageActive } from "~/components/workbench/LiquidPageScope";
import { MaterialPaintBoundary } from "~/components/workbench/MaterialPaintBoundary";
import { INDICATOR_SPRING } from "~/lib/motion";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import { usePoetryLiquid } from "../poetry-material";
import {
  DEFAULT_POETRY_FONT_SIZE,
  DEFAULT_POETRY_LINE_HEIGHT,
  POETRY_FONT_SIZE_MAX,
  POETRY_FONT_SIZE_MIN,
  POETRY_LINE_HEIGHT_MAX,
  POETRY_LINE_HEIGHT_MIN,
  type PoetryReadingLayout,
} from "../store/poetry-store";

interface Props {
  fontSize: number;
  lineHeight: number;
  onFontSizeChange: (size: number) => void;
  onLineHeightChange: (height: number) => void;
  readingLayout?: PoetryReadingLayout;
  canSplit?: boolean;
  onReadingLayoutChange?: (layout: PoetryReadingLayout) => void;
  onReset?: () => void;
}

const LINE_HEIGHT_PRESETS = [
  { value: 1.6, key: "compact" },
  { value: DEFAULT_POETRY_LINE_HEIGHT, key: "default" },
  { value: 2.3, key: "relaxed" },
] as const;

export default function ReadingSettingsPopover({
  fontSize,
  lineHeight,
  onFontSizeChange,
  onLineHeightChange,
  readingLayout,
  canSplit = true,
  onReadingLayoutChange,
  onReset,
}: Props) {
  const { t } = useLingui();
  const active = useLiquidPageActive();
  const liquid = usePoetryLiquid();
  const desktop = useDesktopLayout();
  const titleId = useId();
  const fontId = useId();
  const lineId = useId();
  const layoutId = useId();
  const lineIndicatorId = useId();
  const layoutIndicatorId = useId();

  const modified =
    fontSize !== DEFAULT_POETRY_FONT_SIZE ||
    Math.abs(lineHeight - DEFAULT_POETRY_LINE_HEIGHT) >= 0.01;
  const showLayoutToggle =
    desktop &&
    canSplit &&
    readingLayout !== undefined &&
    onReadingLayoutChange !== undefined;

  function stepFontSize(delta: number) {
    const next = Math.min(
      POETRY_FONT_SIZE_MAX,
      Math.max(POETRY_FONT_SIZE_MIN, fontSize + delta),
    );
    if (next !== fontSize) onFontSizeChange(next);
  }

  function handleReset() {
    if (onReset) {
      onReset();
      return;
    }
    onFontSizeChange(DEFAULT_POETRY_FONT_SIZE);
    onLineHeightChange(DEFAULT_POETRY_LINE_HEIGHT);
  }

  return (
    <Popover>
      <Tooltip liquidMode="essential" open={active ? undefined : false}>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild data-slot="popover-trigger">
            <Button
              type="button"
              variant={liquid ? "outline" : "ghost"}
              size="icon-sm"
              aria-label={t`阅读设置`}
              title={active ? undefined : t`阅读设置`}
            >
              <Type aria-hidden />
            </Button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>{t`阅读设置`}</TooltipContent>
      </Tooltip>
      <PopoverContent
        align="end"
        sideOffset={6}
        collisionPadding={12}
        aria-labelledby={titleId}
        className={
          liquid
            ? "w-76 max-w-[calc(100vw-2rem)] gap-0 p-0 font-sans"
            : "max-h-(--radix-popover-content-available-height) w-76 max-w-[calc(100vw-2rem)] gap-0 overflow-y-auto rounded-xl p-0 font-sans"
        }
      >
        <MaterialPaintBoundary
          generation="poetry-reading-settings"
          shellSelector="[data-poetry-popup-content]"
          regionSelector="[data-poetry-popup-content]"
        >
          <div
            data-glass-list={liquid ? "" : undefined}
            data-poetry-popup-content=""
            data-material-paint-region={liquid ? "" : undefined}
            className={
              liquid
                ? "max-h-(--radix-popover-content-available-height) overflow-y-auto overscroll-contain"
                : "divide-border/75 divide-y"
            }
          >
            {/* 顶栏：标题 + 条件显现的一键重置 */}
            <div className="flex min-h-10 items-center justify-between gap-2 px-3.5 py-2">
              <PopoverTitle
                id={titleId}
                className="text-foreground text-xs font-semibold tracking-wide"
              >
                <Trans>阅读设置</Trans>
              </PopoverTitle>
              {modified ? (
                <Button
                  type="button"
                  variant={active ? "outline" : "ghost"}
                  size="xs"
                  onClick={handleReset}
                  className={
                    active
                      ? "text-muted-foreground hover:text-foreground"
                      : "text-muted-foreground hover:text-foreground px-1.5 text-[11px] md:h-6"
                  }
                >
                  {desktop ? (
                    <RotateCcw className="size-3" aria-hidden />
                  ) : null}
                  <Trans>重置</Trans>
                </Button>
              ) : null}
            </div>

            {/* 固定高度实时诗句标本托盘：拖动滑块时弹窗高度绝不抖动，移动端遮挡正文也能实时预览。 */}
            <div className="px-3.5 py-3">
              <div
                lang="zh-Hans"
                aria-hidden="true"
                className="border-border/75 bg-canvas/70 font-poetry text-foreground flex h-24 flex-col items-center justify-center overflow-hidden rounded-lg border px-3 text-center select-none"
                style={{ fontSize: `${fontSize / 16}rem`, lineHeight }}
              >
                <p className="whitespace-nowrap">明月松间照，</p>
                <p className="whitespace-nowrap">清泉石上流。</p>
              </div>
            </div>

            {/* 字号与行距控制区 */}
            <div className="flex flex-col gap-3.5 px-3.5 py-3">
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span
                    id={fontId}
                    className="text-muted-foreground text-xs font-medium"
                  >
                    <Trans>字号</Trans>
                  </span>
                  <span className="text-foreground font-mono text-xs tabular-nums">
                    {fontSize}px
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    disabled={fontSize <= POETRY_FONT_SIZE_MIN}
                    aria-label={t`缩小`}
                    title={active ? undefined : t`缩小`}
                    onClick={() => stepFontSize(-1)}
                    className={
                      active
                        ? "w-8 shrink-0 p-0 font-mono"
                        : "border-border/80 bg-muted/35 shrink-0 font-mono text-xs md:w-8"
                    }
                  >
                    A-
                  </Button>
                  <Slider
                    materialVariant={liquid ? "glass" : undefined}
                    value={[fontSize]}
                    min={POETRY_FONT_SIZE_MIN}
                    max={POETRY_FONT_SIZE_MAX}
                    step={1}
                    onValueChange={([size]) => onFontSizeChange(size)}
                    aria-labelledby={fontId}
                    aria-valuetext={`${fontSize}px`}
                    className="min-w-0 flex-1"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    disabled={fontSize >= POETRY_FONT_SIZE_MAX}
                    aria-label={t`放大`}
                    title={active ? undefined : t`放大`}
                    onClick={() => stepFontSize(1)}
                    className={
                      active
                        ? "w-8 shrink-0 p-0 font-mono"
                        : "border-border/80 bg-muted/35 shrink-0 font-mono text-xs md:w-8"
                    }
                  >
                    A+
                  </Button>
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span
                    id={lineId}
                    className="text-muted-foreground text-xs font-medium"
                  >
                    <Trans>行距</Trans>
                  </span>
                  <span className="text-foreground font-mono text-xs tabular-nums">
                    {lineHeight.toFixed(1)}
                  </span>
                </div>
                {liquid ? (
                  <ToggleGroup
                    type="single"
                    variant="segmented"
                    materialSize="sm"
                    aria-labelledby={lineId}
                    value={String(lineHeight)}
                    onValueChange={(value) => {
                      if (value) onLineHeightChange(Number(value));
                    }}
                  >
                    {LINE_HEIGHT_PRESETS.map((preset) => (
                      <ToggleGroupItem
                        value={String(preset.value)}
                        key={preset.key}
                      >
                        {preset.key === "compact" ? (
                          <Trans>紧凑</Trans>
                        ) : preset.key === "default" ? (
                          <Trans>默认</Trans>
                        ) : (
                          <Trans>宽松</Trans>
                        )}
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                ) : (
                  <div
                    role="group"
                    aria-labelledby={lineId}
                    className="border-border/80 bg-muted/35 grid grid-cols-3 gap-0.5 rounded-lg border p-0.5"
                  >
                    {LINE_HEIGHT_PRESETS.map((preset) => {
                      const active = Math.abs(lineHeight - preset.value) < 0.01;
                      return (
                        <button
                          key={preset.key}
                          type="button"
                          aria-pressed={active}
                          onClick={() => onLineHeightChange(preset.value)}
                          className={cn(
                            "focus-visible:ring-ring relative isolate flex min-h-10 cursor-pointer items-center justify-center rounded-md px-2 text-xs transition-colors outline-none [-webkit-tap-highlight-color:transparent] focus-visible:ring-2 motion-reduce:transition-none md:min-h-7",
                            active
                              ? "text-foreground font-medium"
                              : "text-muted-foreground hover:text-foreground",
                          )}
                        >
                          {active ? (
                            <m.span
                              layoutId={lineIndicatorId}
                              transition={INDICATOR_SPRING}
                              aria-hidden
                              className="bg-surface pointer-events-none absolute inset-0 -z-10 rounded-[inherit] shadow-xs"
                            />
                          ) : null}
                          {preset.key === "compact" ? (
                            <Trans comment="诗词阅读行距预设：紧凑 1.6">
                              紧凑
                            </Trans>
                          ) : preset.key === "default" ? (
                            <Trans>默认</Trans>
                          ) : (
                            <Trans comment="诗词阅读行距预设：宽松 2.3">
                              宽松
                            </Trans>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
                <Slider
                  materialVariant={liquid ? "glass" : undefined}
                  value={[lineHeight]}
                  min={POETRY_LINE_HEIGHT_MIN}
                  max={POETRY_LINE_HEIGHT_MAX}
                  step={0.1}
                  onValueChange={([height]) =>
                    onLineHeightChange(Math.round(height * 10) / 10)
                  }
                  aria-labelledby={lineId}
                  aria-valuetext={lineHeight.toFixed(1)}
                />
              </div>
            </div>

            {/* 桌面阅读布局切换：仅宽屏显示，与工具条布局开关实时双向同步 */}
            {showLayoutToggle ? (
              <div className="flex flex-col gap-2 px-3.5 py-3">
                <span
                  id={layoutId}
                  className="text-muted-foreground text-xs font-medium"
                >
                  <Trans comment="桌面端诗词阅读的分栏或单栏布局选项">
                    阅读布局
                  </Trans>
                </span>
                {liquid ? (
                  <FixedToggleGroup
                    type="single"
                    materialSize="sm"
                    value={readingLayout}
                    onValueChange={(value) => {
                      if (value === "stacked" || value === "split")
                        onReadingLayoutChange(value);
                    }}
                    aria-labelledby={layoutId}
                  >
                    <ToggleGroupItem value="split">
                      <Trans>对照</Trans>
                    </ToggleGroupItem>
                    <ToggleGroupItem value="stacked">
                      <Trans>通读</Trans>
                    </ToggleGroupItem>
                  </FixedToggleGroup>
                ) : (
                  <div
                    role="group"
                    aria-labelledby={layoutId}
                    className="border-border/80 bg-muted/35 grid grid-cols-2 gap-0.5 rounded-lg border p-0.5"
                  >
                    <button
                      type="button"
                      aria-pressed={readingLayout === "split"}
                      onClick={() => onReadingLayoutChange("split")}
                      className={cn(
                        "focus-visible:ring-ring relative isolate flex min-h-7.5 cursor-pointer items-center justify-center gap-1.5 rounded-md px-2 text-xs transition-colors outline-none focus-visible:ring-2 motion-reduce:transition-none",
                        readingLayout === "split"
                          ? "text-foreground font-medium"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {readingLayout === "split" ? (
                        <m.span
                          layoutId={layoutIndicatorId}
                          transition={INDICATOR_SPRING}
                          aria-hidden
                          className="bg-surface pointer-events-none absolute inset-0 -z-10 rounded-[inherit] shadow-xs"
                        />
                      ) : null}
                      <Columns2 className="size-3.5" aria-hidden />
                      <Trans comment="桌面端诗词左原文右注译分栏布局">
                        对照
                      </Trans>
                    </button>
                    <button
                      type="button"
                      aria-pressed={readingLayout === "stacked"}
                      onClick={() => onReadingLayoutChange("stacked")}
                      className={cn(
                        "focus-visible:ring-ring relative isolate flex min-h-7.5 cursor-pointer items-center justify-center gap-1.5 rounded-md px-2 text-xs transition-colors outline-none focus-visible:ring-2 motion-reduce:transition-none",
                        readingLayout === "stacked"
                          ? "text-foreground font-medium"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {readingLayout === "stacked" ? (
                        <m.span
                          layoutId={layoutIndicatorId}
                          transition={INDICATOR_SPRING}
                          aria-hidden
                          className="bg-surface pointer-events-none absolute inset-0 -z-10 rounded-[inherit] shadow-xs"
                        />
                      ) : null}
                      <Rows2 className="size-3.5" aria-hidden />
                      <Trans comment="桌面端诗词上下单栏通读布局">通读</Trans>
                    </button>
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </MaterialPaintBoundary>
      </PopoverContent>
    </Popover>
  );
}
