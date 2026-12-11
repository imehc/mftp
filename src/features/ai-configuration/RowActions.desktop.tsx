import { Trans, useLingui } from "@lingui/react/macro";
import { Pencil, Trash2 } from "lucide-react";

import { Button } from "~/components/ui/button";

import type { RowActionsProps } from "./types";

export default function RowActionsDesktop(props: RowActionsProps) {
  const { t } = useLingui();
  return (
    <div className="flex shrink-0 items-center gap-0.5">
      {!props.current ? (
        <Button
          variant="ghost"
          size="xs"
          disabled={props.disabled}
          onClick={props.onSelect}
        >
          <Trans>选用</Trans>
        </Button>
      ) : null}
      <Button
        variant="ghost"
        size="icon-xs"
        disabled={props.disabled}
        onClick={props.onEdit}
        aria-label={t`编辑`}
        title={t`编辑`}
      >
        <Pencil />
      </Button>
      <Button
        variant="ghost"
        size="icon-xs"
        disabled={props.disabled || !props.canDelete}
        onClick={props.onDelete}
        aria-label={t`删除`}
        title={!props.canDelete ? t`至少保留一项` : t`删除`}
        className="hover:text-destructive"
      >
        <Trash2 />
      </Button>
    </div>
  );
}
