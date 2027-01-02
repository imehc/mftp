import { Trans, useLingui } from "@lingui/react/macro";
import { ArrowRight, ImageIcon } from "lucide-react";
import { useRef } from "react";

import { AnimatedHeight } from "~/components/motion";
import { Button } from "~/components/ui/button";
import { Field, FieldLabel } from "~/components/ui/field";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Slider } from "~/components/ui/slider";
import { InlineErrorBanner, SurfacePanel } from "~/components/workbench";
import { useLiquidPageActive } from "~/components/workbench/LiquidPageScope";
import { CompressDropzone } from "~/features/media-compress/components/CompressDropzone";
import { CompressResultCard } from "~/features/media-compress/components/CompressResultCard";
import { useMediaLiquid } from "~/features/media-compress/media-liquid";
import {
  RATIO_MAX,
  RATIO_MIN,
  RATIO_STEP,
} from "~/features/media-compress/resize/resize";
import {
  DIMENSION_MODES,
  DimensionInput,
  dimensionModeLabel,
  isDimensionMode,
  ResizeMethodTabs,
} from "~/features/media-compress/resize/ResizeControls";
import { formatBytes } from "~/lib/format";

import { MediaPresets } from "../components/MediaPresets";
import MediaProgress from "../components/MediaProgress";
import { useImageResize } from "./use-image-resize";

const RATIO_PRESETS = [25, 50, 75, 150, 200].map((value) => ({
  value,
  label: String(value) + "%",
}));

export default function ImageResizePanel() {
  const liquid = useMediaLiquid();
  const active = useLiquidPageActive();
  const compact = liquid && active;
  const { t } = useLingui();
  const inputRef = useRef<HTMLInputElement>(null);
  const {
    file,
    previewUrl,
    meta,
    phase,
    error,
    method,
    setMethod,
    ratio,
    setRatio,
    dimensionMode,
    onDimensionModeChange,
    widthInput,
    setWidthInput,
    heightInput,
    setHeightInput,
    edgeInput,
    setEdgeInput,
    resultDims,
    result,
    setResultSize,
    target,
    targetAllowed,
    applyFile,
    onProcess,
    cancel,
  } = useImageResize();

  function onClear() {
    void applyFile(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  const processing = phase === "compressing";
  const targetWidth = target?.width;
  const targetHeight = target?.height;
  const metaWidth = meta?.width;
  const metaHeight = meta?.height;
  const modeField = method === "dimension" && (
    <Field className={compact ? "media-resize-mode" : undefined}>
      <FieldLabel>
        <Trans>尺寸模式</Trans>
      </FieldLabel>
      <Select
        value={dimensionMode}
        onValueChange={(value) => {
          if (isDimensionMode(value)) onDimensionModeChange(value);
        }}
        disabled={processing}
      >
        <SelectTrigger className="w-full" aria-label={t`选择尺寸模式`}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {DIMENSION_MODES.map((mode) => (
              <SelectItem key={mode} value={mode}>
                {dimensionModeLabel(mode)}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  );

  return processing ? (
    <MediaProgress fileName={file?.name ?? ""} onCancel={cancel} />
  ) : (
    <div
      data-media-workspace=""
      className="grid min-w-0 grid-cols-1 items-start gap-3 md:grid-cols-2"
    >
      <CompressDropzone
        preview={
          previewUrl ? (
            <img
              src={previewUrl}
              alt={t`原图预览`}
              className="size-full object-contain"
            />
          ) : undefined
        }
        onClear={onClear}
        inputRef={inputRef}
        accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
        nativeFilter={{
          title: t`选择图片`,
          filterName: t`图片文件`,
          extensions: ["png", "jpg", "jpeg", "webp"],
        }}
        disabled={processing}
        onFile={(next) => void applyFile(next)}
        icon={<ImageIcon className="size-5" />}
        title={<Trans>选择一张图片</Trans>}
        description={<Trans>PNG · JPG · WebP，保持原格式输出</Trans>}
        pickLabel={<Trans>选择图片</Trans>}
        footer={
          file ? (
            <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-xs">
              <span
                className="text-foreground min-w-0 truncate font-medium"
                title={file.name}
              >
                {file.name}
              </span>
              <span className="text-muted-foreground shrink-0 font-mono tabular-nums">
                {formatBytes(file.size)}
                {meta ? ` · ${meta.width}×${meta.height}` : ""}
              </span>
            </div>
          ) : null
        }
      />

      {file ? (
        <SurfacePanel
          variant="inset"
          title={<Trans>输出设置</Trans>}
          className="p-3.5"
        >
          <div
            data-media-dimensions={
              compact && method === "dimension" ? dimensionMode : undefined
            }
            className={
              compact && method === "dimension"
                ? "flex flex-1 flex-wrap content-start items-start gap-3"
                : "grid gap-4"
            }
          >
            <Field className={compact ? "media-resize-mode" : undefined}>
              <FieldLabel>
                <Trans>缩放方式</Trans>
              </FieldLabel>
              <ResizeMethodTabs
                value={method}
                onChange={setMethod}
                disabled={processing}
              />
            </Field>
            {compact && modeField}

            <AnimatedHeight
              transitionKey={`${method}:${method === "dimension" ? dimensionMode : ""}`}
              className="media-resize-values"
              innerClassName="flex flex-col gap-3.5"
            >
              {method === "ratio" ? (
                <Field className="min-w-0">
                  <div
                    data-media-range=""
                    className="flex flex-wrap items-center justify-between gap-2"
                  >
                    <FieldLabel>
                      <Trans>缩放比例</Trans>
                    </FieldLabel>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <MediaPresets
                        presets={RATIO_PRESETS}
                        value={ratio}
                        onChange={setRatio}
                        ariaLabel={t`选择缩放比例`}
                        disabled={processing}
                        numeric
                      />
                      <span className="text-foreground min-w-10 text-right font-mono text-xs font-medium tabular-nums">
                        {ratio}%
                      </span>
                    </div>
                  </div>
                  <Slider
                    materialVariant={compact ? "glass" : undefined}
                    min={RATIO_MIN}
                    max={RATIO_MAX}
                    step={RATIO_STEP}
                    value={[ratio]}
                    onValueChange={(values) => {
                      const next = values[0];
                      if (typeof next === "number") setRatio(next);
                    }}
                    disabled={processing}
                    aria-label={t`选择缩放比例`}
                    className="mt-1"
                  />
                  <div className="text-muted-foreground flex items-center justify-between gap-2 text-[11px]">
                    <span>
                      <Trans context="zoom">缩小</Trans>
                    </span>
                    <span>
                      <Trans context="zoom">放大</Trans>
                    </span>
                  </div>
                </Field>
              ) : (
                <>
                  {!compact && modeField}
                  <div>
                    <div
                      className={
                        compact && dimensionMode !== "exact"
                          ? "grid"
                          : "grid gap-3 md:grid-cols-2"
                      }
                    >
                      {(dimensionMode === "exact" ||
                        dimensionMode === "width") && (
                        <DimensionInput
                          label={<Trans>宽度</Trans>}
                          value={widthInput}
                          disabled={processing}
                          ariaLabel={t`目标宽度`}
                          onChange={setWidthInput}
                        />
                      )}
                      {(dimensionMode === "exact" ||
                        dimensionMode === "height") && (
                        <DimensionInput
                          label={<Trans>高度</Trans>}
                          value={heightInput}
                          disabled={processing}
                          ariaLabel={t`目标高度`}
                          onChange={setHeightInput}
                        />
                      )}
                      {dimensionMode === "longest" && (
                        <DimensionInput
                          label={<Trans>最大边长</Trans>}
                          value={edgeInput}
                          disabled={processing}
                          ariaLabel={t`目标最大边长`}
                          onChange={setEdgeInput}
                        />
                      )}
                      {dimensionMode === "shortest" && (
                        <DimensionInput
                          label={<Trans>最小边长</Trans>}
                          value={edgeInput}
                          disabled={processing}
                          ariaLabel={t`目标最小边长`}
                          onChange={setEdgeInput}
                        />
                      )}
                    </div>
                    {dimensionMode === "exact" ? (
                      <p className="app-description mt-2">
                        <Trans comment="固定宽高与原图比例不同时的后果">
                          宽高比例不同会拉伸变形
                        </Trans>
                      </p>
                    ) : null}
                  </div>
                </>
              )}
            </AnimatedHeight>
          </div>

          <div className="border-border/70 mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-3.5">
            <div className="text-muted-foreground flex flex-wrap items-center gap-1.5 text-xs tabular-nums">
              {target ? (
                <span className="inline-flex items-center gap-1.5 font-mono">
                  {meta ? (
                    <span>
                      {metaWidth}×{metaHeight}
                    </span>
                  ) : null}
                  {meta ? (
                    <ArrowRight
                      aria-hidden
                      className="size-3 shrink-0 opacity-60"
                    />
                  ) : null}
                  <span className="text-foreground font-medium">
                    {targetWidth}×{targetHeight} px
                  </span>
                </span>
              ) : meta ? (
                <span>
                  <Trans>请输入有效的目标尺寸</Trans>
                </span>
              ) : null}
            </div>
            <div className="flex shrink-0 gap-2 max-md:w-full max-md:[&>button]:flex-1">
              <Button
                variant="soft"
                size="sm"
                onClick={() => void onProcess()}
                disabled={!file || !targetAllowed || processing}
              >
                <Trans>开始处理</Trans>
              </Button>
            </div>
          </div>

          {target && !targetAllowed ? (
            <InlineErrorBanner className="mt-3">
              <Trans>目标尺寸需在 1–10000 像素之间</Trans>
            </InlineErrorBanner>
          ) : null}
          {error ? (
            <InlineErrorBanner className="mt-3">{error}</InlineErrorBanner>
          ) : null}
        </SurfacePanel>
      ) : null}

      {result.blob && result.url ? (
        <div className="md:col-span-2">
          <CompressResultCard
            title={<Trans>处理结果</Trans>}
            fileName={result.fileName}
            size={result.size}
            originalSize={meta?.size ?? file?.size ?? 0}
            blob={result.blob}
            onSizeChange={setResultSize}
            extraMeta={
              resultDims ? (
                <span className="text-muted-foreground font-mono text-xs tabular-nums">
                  · {resultDims.width}×{resultDims.height} px
                </span>
              ) : null
            }
            preview={
              <div className="h-44 w-full overflow-hidden rounded-md md:h-64">
                <img
                  src={result.url}
                  alt={t`处理结果预览`}
                  className="h-full w-full object-contain"
                />
              </div>
            }
          />
        </div>
      ) : null}

      {error && !file ? (
        <div className="md:col-span-2">
          <InlineErrorBanner>{error}</InlineErrorBanner>
        </div>
      ) : null}
    </div>
  );
}
