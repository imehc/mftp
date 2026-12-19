import { Trans } from "@lingui/react/macro";
import type { ReactNode } from "react";

import { formatBytes } from "~/lib/format";

interface CompressEstimateBarProps {
  estimatedBytes?: number | null;
  estimatedMin?: number | null;
  estimatedMax?: number | null;
  ratio?: number | null;
  emptyHint?: ReactNode;
  extraMeta?: ReactNode;
  progress?: number;
  showProgress?: boolean;
  progressLabel?: ReactNode;
  primaryAction: ReactNode;
  secondaryAction?: ReactNode;
}

export function CompressEstimateBar({
  estimatedBytes,
  estimatedMin,
  estimatedMax,
  ratio,
  emptyHint,
  extraMeta,
  progress = 0,
  showProgress,
  progressLabel,
  primaryAction,
  secondaryAction,
}: CompressEstimateBarProps) {
  const estimatedMinLabel =
    estimatedMin != null ? formatBytes(estimatedMin) : "";
  const estimatedMaxLabel =
    estimatedMax != null ? formatBytes(estimatedMax) : "";
  const estimatedBytesLabel =
    estimatedBytes != null ? formatBytes(estimatedBytes) : "";
  const ratioPercent = ratio != null ? Math.round(ratio * 100) : 0;

  return (
    <>
      <div className="border-border/70 mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-3.5">
        <div className="text-muted-foreground flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 text-xs tabular-nums">
          {estimatedBytes != null ? (
            <>
              <span className="text-foreground font-mono font-medium">
                {estimatedMin != null && estimatedMax != null ? (
                  <Trans>
                    预估 {estimatedMinLabel} ~ {estimatedMaxLabel}
                  </Trans>
                ) : (
                  <Trans>预估 {estimatedBytesLabel}</Trans>
                )}
              </span>
              {extraMeta}
              {ratio != null ? (
                <span>
                  <Trans>约原体积的 {ratioPercent}%</Trans>
                </span>
              ) : null}
            </>
          ) : emptyHint ? (
            <span>{emptyHint}</span>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center justify-end gap-2 max-md:w-full max-md:[&>button]:flex-1">
          {secondaryAction}
          {primaryAction}
        </div>
      </div>

      {showProgress ? (
        <div className="mt-2.5 flex flex-col gap-1">
          <div className="text-muted-foreground flex items-center justify-between text-xs">
            <span>{progressLabel}</span>
            <span className="font-mono tabular-nums">
              {Math.round(progress)}%
            </span>
          </div>
          <div className="bg-muted h-1.5 overflow-hidden rounded-full">
            <div
              className="bg-primary h-full rounded-full transition-[width] duration-150 motion-reduce:transition-none"
              style={{
                width: `${Math.min(100, Math.max(0, progress))}%`,
              }}
            />
          </div>
        </div>
      ) : null}
    </>
  );
}
