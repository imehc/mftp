import { Trans, useLingui } from "@lingui/react/macro";
import {
  CheckCircle2,
  FileCheck2,
  FileInput,
  KeyRound,
  Layers,
} from "lucide-react";

import { Button } from "~/components/ui/button";
import { PasswordInput } from "~/components/ui/password-input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import type { ImportMode } from "~/types";

import SettingsControl from "../SettingsControl";
import { SettingsGroup, SettingsInfoRow } from "../SettingsEntry";
import { exportSections } from "./sections";
import type { BackupController } from "./use-backup";

export default function ImportPanel({
  controller: c,
}: {
  controller: BackupController;
}) {
  const { t } = useLingui();
  const modeLabels: Record<ImportMode, string> = {
    merge: t`合并`,
    append: t`新增`,
    overwrite: t`覆盖`,
  };
  const modeDescriptions: Record<ImportMode, string> = {
    merge: t`相同记录更新，其余插入。`,
    append: t`全部作为新记录插入，保留原有数据。`,
    overwrite: t`会删除备份涉及模块中的现有记录，再写入新数据。`,
  };
  const findSection = (id: string) => exportSections.find((s) => s.id === id);
  const previewCount = c.file?.preview.sections.length ?? 0;

  return (
    <div className="flex flex-col gap-5">
      <SettingsGroup title={<Trans>备份文件</Trans>}>
        <SettingsControl
          id="import-pick-file"
          icon={c.file ? FileCheck2 : FileInput}
          title={c.file ? c.file.name : <Trans>选择备份文件</Trans>}
          description={
            c.file ? (
              c.file.preview.encrypted ? (
                <Trans>加密备份将在导入时解密，当前无法预览数据范围。</Trans>
              ) : (
                <Trans>
                  包含 {previewCount} 个数据模块，可在下方核对范围。
                </Trans>
              )
            ) : (
              <Trans>支持本应用导出的 JSON 明文或加密备份文件。</Trans>
            )
          }
          compact
        >
          <Button
            id="import-pick-file"
            variant={c.file ? "outline" : "soft"}
            size="sm"
            disabled={c.busy || c.picking}
            onClick={() => void c.pick()}
          >
            {c.pickStage === "picking" ? (
              <Trans>正在选择…</Trans>
            ) : c.pickStage === "reading" ? (
              <Trans>正在读取…</Trans>
            ) : c.pickStage === "inspecting" ? (
              <Trans>正在校验…</Trans>
            ) : c.file ? (
              <Trans>更换文件</Trans>
            ) : (
              <Trans>选择文件</Trans>
            )}
          </Button>
        </SettingsControl>

        {c.file && !c.file.preview.encrypted
          ? c.file.preview.sections.map((id) => {
              const section = findSection(id);
              const Icon = section?.icon ?? CheckCircle2;
              return (
                <SettingsInfoRow
                  key={id}
                  icon={Icon}
                  title={section?.title ?? t`其他应用数据`}
                  value={t`包含`}
                />
              );
            })
          : null}
      </SettingsGroup>

      {c.file && !c.report ? (
        <SettingsGroup title={<Trans>导入选项</Trans>}>
          {c.file.preview.encrypted ? (
            <SettingsControl
              id="import-password"
              icon={KeyRound}
              title={<Trans>备份密码</Trans>}
              description={t`输入导出此备份时设置的密码。`}
            >
              <PasswordInput
                id="import-password"
                value={c.importPassword}
                disabled={c.busy}
                onChange={(e) => c.setImportPassword(e.target.value)}
                autoComplete="off"
                className="w-full max-w-full md:w-48"
              />
            </SettingsControl>
          ) : null}

          <SettingsControl
            id="import-mode"
            icon={Layers}
            title={<Trans>导入模式</Trans>}
            description={modeDescriptions[c.mode]}
          >
            <Select
              value={c.mode}
              disabled={c.busy || c.picking}
              onValueChange={(v) => {
                if (v === "merge" || v === "append" || v === "overwrite")
                  c.setMode(v);
              }}
            >
              <SelectTrigger
                id="import-mode"
                className="w-full max-w-full text-base md:w-48 md:text-xs"
                aria-label={t`导入模式`}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {(["merge", "append", "overwrite"] as const).map((id) => (
                    <SelectItem key={id} value={id}>
                      {modeLabels[id]}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </SettingsControl>
        </SettingsGroup>
      ) : null}

      {c.report ? (
        <SettingsGroup title={<Trans>导入完成</Trans>}>
          {c.report.sections.map(({ section, inserted, updated }) => {
            const meta = findSection(section);
            return (
              <SettingsInfoRow
                key={section}
                icon={meta?.icon ?? CheckCircle2}
                title={meta?.title ?? t`其他应用数据`}
                value={t({
                  comment: "导入结果行的新增和更新数量",
                  message: `新增 ${inserted}，更新 ${updated}`,
                })}
              />
            );
          })}
        </SettingsGroup>
      ) : null}
    </div>
  );
}
