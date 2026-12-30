import { Trans, useLingui } from "@lingui/react/macro";
import { Lock } from "lucide-react";

import { useLiquidMaterialEffects } from "~/components/liquid-glass/MaterialEffects";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { Field, FieldError, FieldLabel } from "~/components/ui/field";
import { PasswordInput } from "~/components/ui/password-input";
import { Switch } from "~/components/ui/switch";

import SettingsControl from "../SettingsControl";
import { SettingsGroup } from "../SettingsEntry";
import type { BackupController } from "./use-backup";

export default function ExportPanel({
  controller: c,
}: {
  controller: BackupController;
}) {
  const { t } = useLingui();
  const liquid = useLiquidMaterialEffects();
  const allSelected = c.selected.size === c.available.length;
  const mismatch = !!c.confirmPassword && c.password !== c.confirmPassword;

  return (
    <div className="flex flex-col gap-5">
      <SettingsGroup
        title={<Trans>选择导出数据</Trans>}
        action={
          <Button
            type="button"
            variant={liquid ? "outline" : "ghost"}
            size="xs"
            disabled={c.busy}
            onClick={c.toggleAll}
          >
            {allSelected ? <Trans>取消全选</Trans> : <Trans>全选</Trans>}
          </Button>
        }
      >
        {c.available.map((s) => (
          <SettingsControl
            key={s.id}
            id={`backup-section-${s.id}`}
            icon={s.icon}
            title={s.title}
            description={s.description}
            compact
          >
            <Checkbox
              id={`backup-section-${s.id}`}
              checked={c.selected.has(s.id)}
              disabled={c.busy}
              onCheckedChange={() => c.toggle(s.id)}
            />
          </SettingsControl>
        ))}
      </SettingsGroup>

      <SettingsGroup title={<Trans>保护备份</Trans>}>
        <SettingsControl
          id="backup-encrypted"
          icon={Lock}
          title={<Trans>加密导出</Trans>}
          description={
            c.encrypted ? (
              <Trans>
                使用密码加密备份文件，请妥善保管密码，导入时需要使用。
              </Trans>
            ) : c.hasSensitiveSelected ? (
              <Trans>
                包含密码库或主机凭据，当前将以明文 JSON 导出，请妥善保管。
              </Trans>
            ) : (
              <Trans>导出为明文 JSON 文件，请妥善保管。</Trans>
            )
          }
          compact
        >
          <Switch
            id="backup-encrypted"
            checked={c.encrypted}
            disabled={c.busy}
            onCheckedChange={(checked) => c.setEncrypted(checked)}
          />
        </SettingsControl>

        {c.encrypted ? (
          <div className="grid gap-3 px-3.5 py-3 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="backup-password" className="text-xs">
                <Trans>备份密码</Trans>
              </FieldLabel>
              <PasswordInput
                id="backup-password"
                value={c.password}
                disabled={c.busy}
                onChange={(e) => c.setPassword(e.target.value)}
                autoComplete="new-password"
              />
            </Field>
            <Field data-invalid={mismatch}>
              <FieldLabel htmlFor="backup-confirm" className="text-xs">
                <Trans>确认密码</Trans>
              </FieldLabel>
              <PasswordInput
                id="backup-confirm"
                value={c.confirmPassword}
                disabled={c.busy}
                onChange={(e) => c.setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                aria-invalid={mismatch}
                aria-describedby={
                  mismatch ? "backup-password-error" : undefined
                }
              />
              {mismatch ? (
                <FieldError id="backup-password-error">{t`两次输入的密码不一致`}</FieldError>
              ) : null}
            </Field>
          </div>
        ) : null}
      </SettingsGroup>
    </div>
  );
}
