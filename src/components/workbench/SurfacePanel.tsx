import { cn } from "cn";
import type { ReactNode } from "react";

/**
 * 统一工作台表面原语：替代业务层手写 rounded/border/bg-card 组合，避免卡片套卡片。
 * - plain：仅做语义分组与标题，无外框，适合属性行列表与主画布分区。
 * - subtle：极柔和底色区分，不加重描边，适合次要提示或内嵌操作带。
 * - inset：极细 1px hairline 描边，适合需要明确边界的独立面板。
 */
export function SurfacePanel({
  title,
  action,
  children,
  variant = "plain",
  className,
}: {
  title?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  variant?: "plain" | "subtle" | "inset";
  className?: string;
}) {
  return (
    <section
      data-slot="surface-panel"
      data-variant={variant}
      className={cn(
        "min-w-0",
        variant === "subtle" && "bg-muted/55 rounded-xl p-3",
        variant === "inset" && "border-border bg-card rounded-xl border p-3",
        className,
      )}
    >
      {title || action ? (
        <div className="mb-2 flex items-center justify-between gap-2">
          {title ? (
            <h2 className="text-muted-foreground text-xs font-medium tracking-wide">
              {title}
            </h2>
          ) : (
            <span />
          )}
          {action ? (
            <div className="flex shrink-0 items-center gap-1">{action}</div>
          ) : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}

/** 扁平 Hairline 列表容器：用极细分割线取代相邻卡片边框堆叠。 */
export function HairlineList({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      data-slot="hairline-list"
      className={cn("divide-border flex min-w-0 flex-col divide-y", className)}
    >
      {children}
    </div>
  );
}
