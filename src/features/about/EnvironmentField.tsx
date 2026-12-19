import { cn } from "cn";
import type { ReactNode } from "react";

/** 环境规格单元格：标签在上、值在下，与设置页其他只读信息共享紧凑排版。 */
export function EnvironmentField({
  label,
  value,
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("min-w-0", className)}>
      <dt className="text-muted-foreground text-[11px] font-medium">{label}</dt>
      <dd className="mt-1 text-sm font-medium break-words tabular-nums">
        {value}
      </dd>
    </div>
  );
}
