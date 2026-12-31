import { useLingui } from "@lingui/react/macro";
import { Check, Copy, Pencil } from "lucide-react";

import { ActionGroup, ActionGroupItem } from "~/components/ui/action-group";

/** 路径字段右侧复用共享动作组，材质与键盘导航遵循统一规范。 */
export default function SftpPathActions({
  liquid,
  copied,
  loading,
  onCopy,
  onEdit,
}: {
  liquid: boolean;
  copied: boolean;
  loading: boolean;
  onCopy: () => void;
  onEdit?: () => void;
}) {
  const { t } = useLingui();
  const Item = liquid ? ActionGroupItem : "button";
  return (
    <ActionGroup
      material={liquid}
      size="sm"
      data-ssh-sftp-path-actions={liquid ? "" : undefined}
      aria-label={t({
        comment: "远端路径的复制与编辑操作组",
        message: "路径操作",
      })}
    >
      <Item
        type="button"
        {...(liquid ? { size: "icon-sm" as const } : {})}
        onClick={onCopy}
        aria-label={t`复制路径`}
        title={t`复制路径`}
        className="text-muted-foreground/75 hover:bg-accent hover:text-foreground cursor-pointer rounded p-1 transition-colors"
      >
        {copied ? (
          <Check className="text-success size-3" />
        ) : (
          <Copy className="size-3" />
        )}
      </Item>
      {onEdit ? (
        <Item
          type="button"
          {...(liquid ? { size: "icon-sm" as const } : {})}
          onClick={onEdit}
          disabled={loading}
          aria-label={t`编辑路径`}
          title={t`编辑路径`}
          className="text-muted-foreground/75 hover:bg-accent hover:text-foreground cursor-pointer rounded p-1 transition-colors"
        >
          <Pencil className="size-3" />
        </Item>
      ) : null}
    </ActionGroup>
  );
}
