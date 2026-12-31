import "./notice-material.css";

import { cn } from "cn";
import { CircleAlert, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";

/**
 * 统一行内提示条（默认错误，支持 `tone="warning"` 告警变体）：
 * 用于列表行、面板内部或局部操作失败/能力受限时的就地反馈，
 * 需全局瞬态提醒时改用 toast，按业务场景择一使用。
 */
export function InlineErrorBanner({
  children,
  action,
  tone = "error",
  className,
}: {
  children: ReactNode;
  action?: ReactNode;
  tone?: "error" | "warning";
  className?: string;
}) {
  const Icon = tone === "warning" ? TriangleAlert : CircleAlert;
  return (
    <div
      role="alert"
      data-slot="inline-error-banner"
      data-tone={tone}
      className={cn(
        "motion-safe:animate-in fade-in-0 slide-in-from-top-1 flex items-center gap-2 rounded-lg border px-2.5 py-2 text-xs leading-5 wrap-break-word duration-150 ease-(--ease-ui-out) motion-reduce:animate-none",
        tone === "warning"
          ? "border-warning/30 bg-warning/8 text-warning"
          : "border-destructive/30 bg-destructive/6 text-destructive",
        className,
      )}
    >
      <div className="flex min-w-0 flex-1 items-start gap-2">
        <Icon
          aria-hidden
          className={cn(
            "my-[3px] size-3.5 shrink-0",
            tone === "warning" ? "text-warning" : "text-destructive",
          )}
        />
        <span className="min-w-0 flex-1">{children}</span>
      </div>
      {action ? <div className="text-foreground shrink-0">{action}</div> : null}
    </div>
  );
}
