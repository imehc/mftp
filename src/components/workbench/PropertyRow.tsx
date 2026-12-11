import { cn } from "cn";
import type { ReactNode } from "react";

/**
 * 无框属性键值行：左侧标签与说明，右侧行内控件、状态胶囊或开关。
 * 窄屏空间不足时自然换行，不强塞边框输入框。
 */
export function PropertyRow({
  label,
  description,
  icon,
  children,
  className,
}: {
  label: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      data-slot="property-row"
      className={cn(
        "flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5",
        className,
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        {icon ? (
          <span className="text-muted-foreground flex size-7 shrink-0 items-center justify-center rounded-md">
            {icon}
          </span>
        ) : null}
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium">{label}</div>
          {description ? (
            <div className="app-description mt-0.5">{description}</div>
          ) : null}
        </div>
      </div>
      <div className="flex max-w-full shrink-0 items-center gap-1.5">
        {children}
      </div>
    </div>
  );
}
