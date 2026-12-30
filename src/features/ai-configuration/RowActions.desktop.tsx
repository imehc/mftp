import { useLingui } from "@lingui/react/macro";
import { CircleCheck, Pencil, Trash2 } from "lucide-react";

import { ActionGroup, ActionGroupItem } from "~/components/ui/action-group";

import type { RowActionsProps } from "./types";

export default function RowActionsDesktop(props: RowActionsProps) {
  const { t } = useLingui();
  return (
    <ActionGroup aria-label={t`模型与密钥操作`}>
      {!props.current ? (
        <ActionGroupItem
          variant="ghost"
          size="icon-xs"
          disabled={props.disabled}
          onClick={props.onSelect}
          aria-label={t`选用`}
          title={t`选用`}
        >
          <CircleCheck className="text-success" />
        </ActionGroupItem>
      ) : null}
      <ActionGroupItem
        variant="ghost"
        size="icon-xs"
        disabled={props.disabled}
        onClick={props.onEdit}
        aria-label={t`编辑`}
        title={t`编辑`}
      >
        <Pencil />
      </ActionGroupItem>
      <ActionGroupItem
        variant="ghost"
        size="icon-xs"
        disabled={props.disabled || !props.canDelete}
        onClick={props.onDelete}
        aria-label={t`删除`}
        title={!props.canDelete ? t`至少保留一项` : t`删除`}
        destructive
      >
        <Trash2 />
      </ActionGroupItem>
    </ActionGroup>
  );
}
