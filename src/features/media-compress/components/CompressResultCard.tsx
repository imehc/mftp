import { Trans, useLingui } from "@lingui/react/macro";
import { ArrowRight, CheckCircle2, Download } from "lucide-react";
import type { ReactNode } from "react";
import { toast } from "sonner";

import { Button } from "~/components/ui/button";
import { sizeDeltaPercent } from "~/features/media-compress/format";
import { describeError } from "~/lib/errors";
import { downloadBlob } from "~/lib/files";
import { formatBytes } from "~/lib/format";

interface CompressResultCardProps {
  fileName: string;
  size: number;
  originalSize: number;
  blob: Blob;
  preview?: ReactNode;
  onSizeChange?: (actualSize: number) => void;
  /** 卡片标题；默认使用本地化的“压缩结果”标签。 */
  title?: ReactNode;
  /** 在体积对比前展示的额外元数据（如输出尺寸）。 */
  extraMeta?: ReactNode;
}

export function CompressResultCard({
  fileName,
  size,
  originalSize,
  blob,
  preview,
  onSizeChange,
  title,
  extraMeta,
}: CompressResultCardProps) {
  const { t } = useLingui();
  const delta = sizeDeltaPercent(originalSize, size);

  async function onDownload() {
    try {
      const saved = await downloadBlob(blob, fileName);
      if (saved !== false) {
        toast.success(t`已保存`);
        if (saved !== size) onSizeChange?.(saved);
      }
    } catch (error) {
      toast.error(describeError(error, t));
    }
  }

  return (
    <section
      data-media-result=""
      className="border-border bg-card overflow-hidden rounded-xl border"
    >
      <div className="border-border/70 flex flex-wrap items-center justify-between gap-3 border-b px-3.5 py-2.5">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
          <span className="text-success inline-flex items-center gap-1.5 text-xs font-semibold">
            <CheckCircle2 aria-hidden className="size-3.5 shrink-0" />
            <h2>{title ?? <Trans>压缩结果</Trans>}</h2>
          </span>
          <span className="text-muted-foreground inline-flex items-center gap-1.5 font-mono text-xs tabular-nums">
            <span>{formatBytes(originalSize)}</span>
            <ArrowRight aria-hidden className="size-3 shrink-0 opacity-60" />
            <span className="text-foreground font-medium">
              {formatBytes(size)}
            </span>
          </span>
          {delta != null && delta > 0 ? (
            <span className="bg-success/12 text-success rounded px-1.5 py-0.25 font-mono text-[11px] font-medium tabular-nums">
              {t`减小 ${delta}%`}
            </span>
          ) : null}
          {extraMeta}
        </div>
        <Button
          variant="soft"
          size="sm"
          title={fileName}
          className="max-md:w-full"
          onClick={() => void onDownload()}
        >
          <Download data-icon="inline-start" />
          <Trans>下载</Trans>
        </Button>
      </div>

      {preview ? <div className="bg-canvas/55 p-3">{preview}</div> : null}

      <div className="border-border/70 text-muted-foreground border-t px-3.5 py-2 font-mono text-xs break-all">
        {fileName}
      </div>
    </section>
  );
}
