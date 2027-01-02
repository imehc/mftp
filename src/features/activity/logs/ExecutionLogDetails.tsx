import { useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { toast } from "sonner";

import { CopyButton } from "~/components/CopyButton";
import { useLiquidPageActive } from "~/components/workbench/LiquidPageScope";
import { describeError } from "~/lib/errors";

import type { ExecutionLogBlock } from "./execution-log-stream";

/** 执行日志正文分块：每块采用统一圆角轻描边面板 + 顶栏标题与单块复制按钮，错误块柔和红底强调。 */
export default function ExecutionLogDetails({
  blocks,
}: {
  blocks: ExecutionLogBlock[];
}) {
  const { t } = useLingui();
  const liquid = useLiquidPageActive();

  return (
    <div className="flex min-w-0 flex-col gap-3" data-log-stream>
      {blocks.map((block, index) => {
        const isError =
          block.kind === "appError" || block.kind === "transportError";
        return (
          <section
            key={index}
            role={isError ? "alert" : undefined}
            data-log-block={block.kind}
            className={cn(
              "min-w-0 overflow-hidden rounded-xl border",
              isError
                ? "border-destructive/35 bg-destructive/5"
                : "border-border/80 bg-card/70",
            )}
          >
            <div
              className={cn(
                "flex items-center justify-between gap-2 border-b py-1.5 pr-2 pl-3.5 md:px-3.5 md:py-2",
                isError
                  ? "border-destructive/20 bg-destructive/8"
                  : "border-border/70 bg-muted/35",
              )}
            >
              <h2
                className={cn(
                  "min-w-0 truncate text-xs font-medium",
                  isError ? "text-destructive" : "text-muted-foreground",
                )}
              >
                {block.title}
              </h2>
              {block.text ? (
                <CopyButton
                  variant={liquid ? "outline" : "ghost"}
                  materialBackdrop={liquid ? "scene" : undefined}
                  size="icon-xs"
                  value={block.text}
                  label={t`复制`}
                  onError={(error) => toast.error(describeError(error, t))}
                />
              ) : null}
            </div>
            {block.text ? (
              <pre className="min-w-0 overflow-x-auto px-3.5 py-3 font-mono text-xs leading-relaxed break-all whitespace-pre-wrap select-text">
                {block.text}
              </pre>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}
