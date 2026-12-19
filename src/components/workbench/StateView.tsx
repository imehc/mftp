import { cn } from "cn";
import type { ReactNode } from "react";

import { Spinner } from "~/components/ui/spinner";

/**
 * 统一页面与区块状态视图（加载 / 空态 / 错误）。
 * 错误态固定使用 role="alert"，加载态使用 role="status"，并允许就近提供主动作或重试入口。
 */
export function StateView({
  kind,
  icon,
  title,
  description,
  action,
  className,
}: {
  kind: "loading" | "empty" | "error";
  icon?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  const isError = kind === "error";
  return (
    <div
      data-slot="state-view"
      role={isError ? "alert" : kind === "loading" ? "status" : undefined}
      className={cn(
        "motion-safe:animate-in fade-in-0 flex flex-col items-center justify-center gap-2.5 px-4 py-10 text-center duration-150 ease-(--ease-ui-out) motion-reduce:animate-none",
        className,
      )}
    >
      {kind === "loading" ? (
        <Spinner className="text-muted-foreground size-5" />
      ) : icon ? (
        <span
          className={cn(
            "flex size-9 items-center justify-center rounded-lg",
            isError
              ? "bg-destructive/10 text-destructive"
              : "bg-muted text-muted-foreground",
          )}
        >
          {icon}
        </span>
      ) : null}
      <div className="flex max-w-sm flex-col gap-1">
        <p
          className={cn(
            "text-sm font-medium",
            isError ? "text-destructive" : "text-foreground",
          )}
        >
          {title}
        </p>
        {description ? <p className="app-description">{description}</p> : null}
      </div>
      {action ? (
        <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
          {action}
        </div>
      ) : null}
    </div>
  );
}
