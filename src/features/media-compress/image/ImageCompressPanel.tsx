import { Trans, useLingui } from "@lingui/react/macro";
import { ImageIcon } from "lucide-react";
import { useRef } from "react";

import { Button } from "~/components/ui/button";
import { Field, FieldLabel } from "~/components/ui/field";
import { Tabs, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { InlineErrorBanner, SurfacePanel } from "~/components/workbench";
import { CompressDropzone } from "~/features/media-compress/components/CompressDropzone";
import { CompressEstimateBar } from "~/features/media-compress/components/CompressEstimateBar";
import { CompressQualityField } from "~/features/media-compress/components/CompressQualityField";
import { CompressResultCard } from "~/features/media-compress/components/CompressResultCard";
import {
  IMAGE_QUALITY_MAX,
  IMAGE_QUALITY_MIN,
  IMAGE_QUALITY_STEP,
} from "~/features/media-compress/image/compress";
import { formatBytes } from "~/lib/format";

import MediaProgress from "../components/MediaProgress";
import { useMediaLiquid } from "../media-liquid";
import { useImageCompress } from "./use-image-compress";

export default function ImageCompressPanel() {
  const { t } = useLingui();
  const liquid = useMediaLiquid();
  const inputRef = useRef<HTMLInputElement>(null);
  const {
    file,
    previewUrl,
    meta,
    outputFormat,
    setOutputFormat,
    quality,
    setQuality,
    phase,
    progress,
    error,
    avifOk,
    estimate,
    result,
    setResultSize,
    applyFile,
    onCompress,
    cancel,
  } = useImageCompress();

  function onClear() {
    void applyFile(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  const qualityPresets = [
    { label: <Trans>极限</Trans>, value: 55 },
    { label: <Trans>均衡</Trans>, value: 80 },
    { label: <Trans>高清</Trans>, value: 92 },
  ] as const;

  const processingView = phase === "compressing";
  return processingView ? (
    <MediaProgress
      fileName={file?.name ?? ""}
      progress={progress}
      onCancel={cancel}
    />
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
        disabled={phase === "probing"}
        onFile={(next) => void applyFile(next)}
        icon={<ImageIcon className="size-5" />}
        title={<Trans>选择一张图片</Trans>}
        description={<Trans>PNG · JPG · WebP</Trans>}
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
          <div className="grid gap-4">
            <Field>
              <FieldLabel>
                <Trans>输出格式</Trans>
              </FieldLabel>
              <Tabs
                value={outputFormat}
                onValueChange={(value) => {
                  if (
                    value === "jpg" ||
                    value === "png" ||
                    value === "webp" ||
                    value === "avif"
                  ) {
                    setOutputFormat(value);
                  }
                }}
                className="gap-0"
              >
                <TabsList
                  size={liquid ? "md" : undefined}
                  aria-label={t`选择输出格式`}
                  className="h-8 w-full p-0.5"
                >
                  <TabsTrigger
                    value="jpg"
                    disabled={phase === "probing"}
                    className="flex-1 text-xs"
                  >
                    JPG
                  </TabsTrigger>
                  <TabsTrigger
                    value="png"
                    disabled={phase === "probing"}
                    className="flex-1 text-xs"
                  >
                    PNG
                  </TabsTrigger>
                  <TabsTrigger
                    value="webp"
                    disabled={phase === "probing"}
                    className="flex-1 text-xs"
                  >
                    WebP
                  </TabsTrigger>
                  {avifOk ? (
                    <TabsTrigger
                      value="avif"
                      disabled={phase === "probing"}
                      className="flex-1 text-xs"
                    >
                      AVIF
                    </TabsTrigger>
                  ) : null}
                </TabsList>
              </Tabs>
            </Field>

            <CompressQualityField
              value={quality}
              min={IMAGE_QUALITY_MIN}
              max={IMAGE_QUALITY_MAX}
              step={IMAGE_QUALITY_STEP}
              disabled={outputFormat === "png"}
              ariaLabel={t`选择压缩程度`}
              onChange={setQuality}
              presets={qualityPresets}
              rightHint={
                outputFormat === "png" ? (
                  <span className="min-w-0 text-right">
                    <Trans>PNG 为无损格式，压缩程度影响有限</Trans>
                  </span>
                ) : undefined
              }
            />
          </div>

          <CompressEstimateBar
            estimatedBytes={estimate?.estimatedBytes}
            estimatedMin={estimate?.estimatedMin}
            estimatedMax={estimate?.estimatedMax}
            ratio={estimate?.ratio}
            showProgress={progress > 0}
            progress={progress}
            progressLabel={
              phase === "done" ? <Trans>完成</Trans> : <Trans>准备中</Trans>
            }
            primaryAction={
              <Button
                variant="soft"
                size="sm"
                onClick={() => void onCompress()}
                disabled={!file}
              >
                <Trans>开始压缩</Trans>
              </Button>
            }
          />

          {error ? (
            <InlineErrorBanner className="mt-3">{error}</InlineErrorBanner>
          ) : null}
        </SurfacePanel>
      ) : null}

      {result.blob && result.url ? (
        <div className="md:col-span-2">
          <CompressResultCard
            fileName={result.fileName}
            size={result.size}
            originalSize={meta?.size ?? file?.size ?? 0}
            blob={result.blob}
            onSizeChange={setResultSize}
            preview={
              <div className="h-44 w-full overflow-hidden rounded-md md:h-64">
                <img
                  src={result.url}
                  alt={t`压缩结果预览`}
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
