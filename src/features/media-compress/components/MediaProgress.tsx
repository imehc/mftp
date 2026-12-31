import { Trans } from "@lingui/react/macro";
import { LoaderCircle } from "lucide-react";
import type { ReactNode } from "react";

import { SurfacePanel } from "~/components/workbench";

import { MediaCancelButton } from "../MediaProcessingGuard";

export default function MediaProgress({
  fileName,
  progress,
  label,
  onCancel,
}: {
  fileName: string;
  progress?: number;
  label?: ReactNode;
  onCancel: () => void;
}) {
  const percent =
    progress == null ? null : Math.round(Math.min(100, Math.max(0, progress)));

  return (
    <SurfacePanel
      variant="plain"
      className="border-border bg-card mx-auto flex max-w-lg flex-col gap-4 rounded-xl border p-5"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <LoaderCircle className="text-primary size-4 motion-safe:animate-spin" />
          <Trans>正在处理</Trans>
        </h2>
        {percent != null ? (
          <span className="text-foreground font-mono text-sm font-semibold tabular-nums">
            {percent}%
          </span>
        ) : null}
      </div>

      <p className="text-foreground/90 font-mono text-xs break-all">
        {fileName}
      </p>

      <div className="flex flex-col gap-1.5">
        <span className="text-muted-foreground text-xs">
          {label ?? <Trans>处理中</Trans>}
        </span>
        {percent != null ? (
          <div
            role="progressbar"
            aria-label={fileName}
            aria-valuenow={percent}
            aria-valuemin={0}
            aria-valuemax={100}
            className="bg-muted h-1.5 overflow-hidden rounded-full"
          >
            <div
              className="bg-primary h-full rounded-full transition-[width] duration-150 motion-reduce:transition-none"
              style={{ width: `${percent}%` }}
            />
          </div>
        ) : null}
      </div>

      <div className="border-border/70 flex flex-wrap items-center justify-between gap-2 border-t pt-3">
        <p className="app-description">
          <Trans comment="媒体处理进行中，关闭应用会中断处理">
            请勿关闭应用
          </Trans>
        </p>
        <div className="max-md:w-full max-md:[&>button]:w-full">
          <MediaCancelButton onConfirm={onCancel} />
        </div>
      </div>
    </SurfacePanel>
  );
}
