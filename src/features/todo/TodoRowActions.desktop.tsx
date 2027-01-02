import { useLingui } from "@lingui/react/macro";
import { Archive, ArchiveRestore, Pencil, Trash2 } from "lucide-react";

import { ActionGroup, ActionGroupItem } from "~/components/ui/action-group";

import type { TodoRowActionsProps } from "./todo-row-actions";

/** 列表和详情保留各自的间距和尺寸，液态时合并为一组玻璃操作。 */
export default function TodoRowActionsDesktop({
  liquid,
  inspector = false,
  disabled,
  abandoned,
  onEdit,
  onDelete,
  onToggleAbandon,
}: TodoRowActionsProps & { liquid: boolean; inspector?: boolean }) {
  const { t } = useLingui();
  const abandon = abandoned ? t`恢复待办` : t`标记为已废弃`;
  const size = liquid ? "icon" : inspector ? "icon-sm" : "icon-xs";
  const buttons = (
    <>
      <ActionGroupItem
        size={size}
        disabled={disabled}
        onClick={onEdit}
        aria-label={t`编辑待办`}
        title={t`编辑待办`}
      >
        <Pencil />
      </ActionGroupItem>
      <ActionGroupItem
        size={size}
        disabled={disabled}
        onClick={onToggleAbandon}
        aria-label={abandon}
        title={abandon}
      >
        {abandoned ? <ArchiveRestore /> : <Archive />}
      </ActionGroupItem>
      <ActionGroupItem
        size={size}
        destructive={liquid}
        className={
          liquid ? undefined : "text-muted-foreground hover:text-destructive"
        }
        disabled={disabled}
        onClick={onDelete}
        aria-label={t`删除待办`}
        title={t`删除待办`}
      >
        <Trash2 />
      </ActionGroupItem>
    </>
  );
  const actions = liquid ? (
    <ActionGroup size={inspector ? "md" : "sm"} aria-label={t`待办操作`}>
      {buttons}
    </ActionGroup>
  ) : (
    buttons
  );
  if (inspector)
    return liquid ? (
      actions
    ) : (
      <div className="flex items-center gap-0.5">{actions}</div>
    );

  return (
    <div
      className={
        liquid
          ? "pointer-events-none absolute right-3 z-10 opacity-0 transition-opacity group-focus-within/row:pointer-events-auto group-focus-within/row:opacity-100 group-hover/row:pointer-events-auto group-hover/row:opacity-100 motion-reduce:transition-none pointer-coarse:pointer-events-auto pointer-coarse:static pointer-coarse:opacity-100"
          : "bg-background/95 ring-border/70 pointer-events-none absolute top-1/2 right-2.5 z-10 flex shrink-0 -translate-y-1/2 items-center gap-0.5 rounded-md px-0.5 py-0.5 opacity-0 shadow-xs ring-1 backdrop-blur-xs transition-opacity group-focus-within/row:pointer-events-auto group-focus-within/row:opacity-100 group-hover/row:pointer-events-auto group-hover/row:opacity-100 motion-reduce:transition-none pointer-coarse:pointer-events-auto pointer-coarse:static pointer-coarse:translate-y-0 pointer-coarse:bg-transparent pointer-coarse:opacity-100 pointer-coarse:shadow-none pointer-coarse:ring-0"
      }
    >
      {actions}
    </div>
  );
}
