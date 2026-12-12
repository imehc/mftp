import { cn } from "cn";
import { CircleAlert } from "lucide-react";
import type { ReactNode } from "react";

/**
 * 统一行内错误提示条：
 * 用于列表行、面板内部或局部操作失败时的就地错误反馈（与日志错误块共享柔和红底细描边语义），
 * 需全局瞬态提醒时改用 toast，按业务场景择一使用。
 */
export function InlineErrorBanner({
  children,
  action,
  className,
}: {
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      role="alert"
      data-slot="inline-error-banner"
      className={cn(
        "border-destructive/30 bg-destructive/6 text-destructive flex items-start gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs wrap-break-word",
        className,
      )}
    >
      <CircleAlert aria-hidden className="mt-0.5 size-3.5 shrink-0" />
      <span className="min-w-0 flex-1">{children}</span>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}
