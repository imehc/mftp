import { ChevronDown } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

import { Button } from "~/components/ui/button";

/** 设置行内嵌菜单触发器：与 SelectTrigger 共享同一柔和微填充表面、轻描边与紧凑字号。 */
export default function SettingMenuTrigger({
  label,
  ...props
}: ComponentProps<typeof Button> & { label: ReactNode }) {
  return (
    <Button
      {...props}
      type="button"
      variant="outline"
      // 设置值允许换行，表面高度由完整标签决定。
      density="default"
      className="border-border/80 bg-muted/40 hover:border-border hover:bg-muted/55 h-auto min-h-8 w-44 max-w-full justify-between py-1 pr-2 pl-2.5 text-left text-xs font-normal whitespace-normal"
    >
      <span className="min-w-0 wrap-break-word">{label}</span>
      <ChevronDown aria-hidden className="text-muted-foreground size-3.5" />
    </Button>
  );
}
