import { useLingui } from "@lingui/react/macro";
import { Archive, ArchiveRestore, Pencil, Trash2 } from "lucide-react";

import { Button } from "~/components/ui/button";

import type { TodoRowActionsProps } from "./todo-row-actions";

/** 宽屏精细指针布局：绝对定位浮于行尾，不占用默认行内宽度，避免正文提前换行或截断。 */
export default function TodoRowActionsDesktop({
  disabled,
  abandoned,
  onEdit,
  onDelete,
  onToggleAbandon,
}: TodoRowActionsProps) {
  const { t } = useLingui();
  const AbandonIcon = abandoned ? ArchiveRestore : Archive;
  return (
    <div className="bg-background/95 ring-border/70 pointer-events-none absolute top-1/2 right-2.5 z-10 flex shrink-0 -translate-y-1/2 items-center gap-0.5 rounded-md px-0.5 py-0.5 opacity-0 shadow-xs ring-1 backdrop-blur-xs transition-opacity group-focus-within/row:pointer-events-auto group-focus-within/row:opacity-100 group-hover/row:pointer-events-auto group-hover/row:opacity-100 motion-reduce:transition-none pointer-coarse:pointer-events-auto pointer-coarse:static pointer-coarse:translate-y-0 pointer-coarse:bg-transparent pointer-coarse:opacity-100 pointer-coarse:shadow-none pointer-coarse:ring-0">
      <Button
        variant="ghost"
        size="icon-xs"
        disabled={disabled}
        onClick={onEdit}
        aria-label={t`编辑待办`}
        title={t`编辑待办`}
      >
        <Pencil />
      </Button>
      <Button
        variant="ghost"
        size="icon-xs"
        disabled={disabled}
        onClick={onToggleAbandon}
        aria-label={abandoned ? t`恢复待办` : t`标记为已废弃`}
        title={abandoned ? t`恢复待办` : t`标记为已废弃`}
      >
        <AbandonIcon />
      </Button>
      <Button
        variant="ghost"
        size="icon-xs"
        disabled={disabled}
        onClick={onDelete}
        aria-label={t`删除待办`}
        title={t`删除待办`}
        className="text-muted-foreground hover:text-destructive"
      >
        <Trash2 />
      </Button>
    </div>
  );
}
