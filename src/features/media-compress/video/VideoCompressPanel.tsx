import { Trans, useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { FileVideo, VideoOff } from "lucide-react";
import { useRef } from "react";

import FixedToggleGroup from "~/components/FixedToggleGroup";
import { Button } from "~/components/ui/button";
import { Field, FieldLabel } from "~/components/ui/field";
import { Switch } from "~/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { ToggleGroupItem } from "~/components/ui/toggle-group";
import {
  InlineErrorBanner,
  PropertyRow,
  StateView,
  SurfacePanel,
} from "~/components/workbench";
import { CompressDropzone } from "~/features/media-compress/components/CompressDropzone";
import { CompressEstimateBar } from "~/features/media-compress/components/CompressEstimateBar";
import { CompressQualityField } from "~/features/media-compress/components/CompressQualityField";
import { CompressResultCard } from "~/features/media-compress/components/CompressResultCard";
import { formatDuration } from "~/features/media-compress/format";
import {
  VIDEO_QUALITY_MAX,
  VIDEO_QUALITY_MIN,
  VIDEO_QUALITY_STEP,
} from "~/features/media-compress/video/compress";
import { formatBytes } from "~/lib/format";

import MediaProgress from "../components/MediaProgress";
import { useMediaLiquid } from "../media-liquid";
import { useVideoCompress } from "./use-video-compress";

const resolutions = ["original", "1080p", "720p", "480p", "360p"] as const;

export default function VideoCompressPanel() {
  const { t } = useLingui();
  const liquid = useMediaLiquid();
  const inputRef = useRef<HTMLInputElement>(null);
  const {
    file,
    previewUrl,
    meta,
    resolution,
    setResolution,
    quality,
    setQuality,
    keepAudio,
    setKeepAudio,
    phase,
    progress,
    error,
    codecOk,
    audioCodecOk,
    estimate,
    stageLabel,
    result,
    setResultSize,
    applyFile,
    onCompress,
    cancel,
  } = useVideoCompress();

  function onClear() {
    void applyFile(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  function chooseResolution(next: string) {
    const value = resolutions.find((item) => item === next);
    if (value) setResolution(value);
  }

  const qualityPresets = [
    { label: <Trans>极限</Trans>, value: 55 },
    { label: <Trans>均衡</Trans>, value: 75 },
    { label: <Trans>高清</Trans>, value: 90 },
  ] as const;

  const processingView = phase === "compressing";
  if (!codecOk) {
    return (
      <SurfacePanel variant="inset" className="py-4">
        <StateView
          kind="empty"
          icon={<VideoOff className="size-4" />}
          title={<Trans>当前设备不支持视频压缩</Trans>}
          description={
            <Trans comment="WebView 缺少视频编码能力">
              当前环境缺少视频编码能力。
            </Trans>
          }
          action={
            <Button asChild variant="soft" size="sm">
              <Link
                to="/tools/media-compress"
                search={{ mode: "image" }}
                replace
              >
                <Trans>图片压缩</Trans>
              </Link>
            </Button>
          }
        />
      </SurfacePanel>
    );
  }

  return processingView ? (
    <MediaProgress
      fileName={file?.name ?? ""}
      progress={progress}
      label={stageLabel}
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
            <video
              src={previewUrl}
              controls
              playsInline
              className="size-full object-contain"
            />
          ) : undefined
        }
        onClear={onClear}
        inputRef={inputRef}
        accept=".mp4,.mov,.m4v,video/mp4,video/quicktime"
        nativeFilter={{
          title: t`选择视频`,
          filterName: t`视频文件`,
          extensions: ["mp4", "mov", "m4v"],
        }}
        disabled={!codecOk}
        onFile={(next) => void applyFile(next)}
        icon={<FileVideo className="size-5" />}
        title={<Trans>选择一个视频</Trans>}
        description={<Trans>MP4 · MOV · M4V，文件不会上传</Trans>}
        pickLabel={<Trans>选择视频</Trans>}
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
                {meta
                  ? ` · ${meta.width}×${meta.height} · ${formatDuration(meta.duration)}`
                  : ""}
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
            <Field className="min-w-0">
              <FieldLabel>
                <Trans>输出分辨率</Trans>
              </FieldLabel>
              {liquid ? (
                <FixedToggleGroup
                  type="single"
                  value={resolution}
                  onValueChange={chooseResolution}
                  aria-label={t`选择输出分辨率`}
                  disabled={phase === "probing"}
                  materialSize="md"
                >
                  {resolutions.map((value) => (
                    <ToggleGroupItem key={value} value={value}>
                      {value === "original" ? <Trans>原始</Trans> : value}
                    </ToggleGroupItem>
                  ))}
                </FixedToggleGroup>
              ) : (
                <Tabs
                  value={resolution}
                  onValueChange={chooseResolution}
                  className="gap-0"
                >
                  <TabsList
                    aria-label={t`选择输出分辨率`}
                    className="h-8 w-full max-w-full [scrollbar-width:none] justify-start overflow-x-auto p-0.5 md:justify-center"
                  >
                    {resolutions.map((value) => (
                      <TabsTrigger
                        key={value}
                        value={value}
                        disabled={phase === "probing"}
                        className={
                          value === "original"
                            ? "flex-1 px-1.5 text-xs"
                            : "flex-1 px-1.5 text-xs tabular-nums"
                        }
                      >
                        {value === "original" ? <Trans>原始</Trans> : value}
                      </TabsTrigger>
                    ))}
                  </TabsList>
                </Tabs>
              )}
            </Field>

            <CompressQualityField
              value={quality}
              min={VIDEO_QUALITY_MIN}
              max={VIDEO_QUALITY_MAX}
              step={VIDEO_QUALITY_STEP}
              disabled={phase === "probing"}
              ariaLabel={t`选择压缩程度`}
              onChange={setQuality}
              presets={qualityPresets}
            />

            <PropertyRow
              label={
                <label htmlFor="video-keep-audio" className="cursor-pointer">
                  <Trans>保留音频</Trans>
                </label>
              }
              description={
                meta && !meta.hasAudio ? (
                  <Trans>源视频没有音轨</Trans>
                ) : !audioCodecOk ? (
                  <Trans>当前 WebView 不支持音频转码</Trans>
                ) : (
                  <Trans>关闭可进一步减小体积</Trans>
                )
              }
              className="border-border/70 border-t pt-3 pb-0"
            >
              <Switch
                id="video-keep-audio"
                aria-label={t`保留音频`}
                checked={keepAudio}
                onCheckedChange={setKeepAudio}
                disabled={meta?.hasAudio === false || !audioCodecOk}
              />
            </PropertyRow>
          </div>

          <CompressEstimateBar
            estimatedBytes={estimate?.estimatedBytes}
            estimatedMin={estimate?.estimatedMin}
            estimatedMax={estimate?.estimatedMax}
            extraMeta={
              estimate ? (
                <span className="font-mono">
                  {estimate.outputWidth}×{estimate.outputHeight}
                </span>
              ) : null
            }
            showProgress={progress > 0}
            progress={progress}
            progressLabel={stageLabel}
            primaryAction={
              <Button
                variant="soft"
                size="sm"
                onClick={() => void onCompress()}
                disabled={!file || !codecOk}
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

      {result.url && result.blob ? (
        <div className="md:col-span-2">
          <CompressResultCard
            fileName={result.fileName}
            size={result.size}
            originalSize={meta?.size ?? file?.size ?? 0}
            blob={result.blob}
            onSizeChange={setResultSize}
            preview={
              <div className="h-44 w-full overflow-hidden rounded-md md:h-64">
                <video
                  src={result.url}
                  controls
                  playsInline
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
