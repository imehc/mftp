import { Trans, useLingui } from "@lingui/react/macro";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { isTauri } from "@tauri-apps/api/core";
import { ArrowRightLeft, Download, History, Languages } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import type { TranslationPreferences } from "~/bindings";
import { Button } from "~/components/ui/button";
import { Switch } from "~/components/ui/switch";
import { StateView } from "~/components/workbench";
import SettingChoice from "~/features/settings/SettingChoice";
import SettingsControl from "~/features/settings/SettingsControl";
import {
  SettingsEntry,
  SettingsGroup,
} from "~/features/settings/SettingsEntry";
import {
  SelectionPositionSetting,
  SelectionSetting,
} from "~/features/translation/selection/integration";
import { describeError } from "~/lib/errors";
import { translationPreferences, translationPreferencesSave } from "~/lib/ipc";
import { selectionTranslationSupportedPlatform } from "~/lib/platform";
import { ipcQuery, queryScopeGuard } from "~/lib/query-client";

import { languages } from "./languages";
import { ModelManager } from "./ModelManager";
import { useTranslation } from "./use-translation";

const preferencesQuery = ipcQuery(
  ["translation", "preferences"],
  translationPreferences,
);

/**
 * 翻译与划词设置页：
 * 与其余设置子页共用统一的 SettingsGroup 单列节奏，
 * 将“翻译偏好”“划词翻译”“离线模型”清晰分层，并补齐加载/失败重试态。
 */
export default function TranslationSettings() {
  const { t, i18n } = useLingui();
  const client = useQueryClient();
  const query = useQuery(preferencesQuery);
  const [saving, setSaving] = useState(false);
  const [modelsOpen, setModelsOpen] = useState(false);
  const modelController = useTranslation();
  const prefs = query.data;
  const options = languages
    .filter((lang) => lang.value !== "auto")
    .map((lang) => ({ value: lang.value, label: i18n._(lang.label) }));
  const showSelectionGroup =
    isTauri() && selectionTranslationSupportedPlatform();

  async function save(update: Partial<TranslationPreferences>) {
    if (!prefs || saving) return;
    const active = queryScopeGuard(client, "translation");
    setSaving(true);
    try {
      const next = { ...prefs, ...update };
      await translationPreferencesSave(next);
      if (active()) client.setQueryData(preferencesQuery.queryKey, next);
    } catch (error) {
      toast.error(describeError(error, t));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div data-settings-translation="" className="flex flex-col gap-5">
      <SettingsGroup title={t`翻译偏好`}>
        {prefs ? (
          <>
            <SettingChoice
              id="translation-from-chinese"
              icon={Languages}
              title={t`中文译为`}
              value={prefs.chineseTarget}
              options={options}
              disabled={saving}
              onChange={(chineseTarget) => void save({ chineseTarget })}
            />
            <SettingChoice
              id="translation-from-english"
              icon={ArrowRightLeft}
              title={t`英文译为`}
              value={prefs.englishTarget}
              options={options}
              disabled={saving}
              onChange={(englishTarget) => void save({ englishTarget })}
            />
            <SettingsControl
              id="translation-save"
              icon={History}
              title={t`保存翻译历史`}
              description={t`在本机保存成功翻译的原文和译文。`}
              compact
            >
              <Switch
                id="translation-save"
                checked={prefs.saveHistory}
                disabled={saving}
                onCheckedChange={(saveHistory) => void save({ saveHistory })}
              />
            </SettingsControl>
          </>
        ) : query.error ? (
          <StateView
            kind="error"
            className="py-6"
            title={<Trans>读取翻译偏好失败</Trans>}
            description={describeError(query.error, t)}
            action={
              <Button
                variant="outline"
                size="sm"
                onClick={() => void query.refetch()}
              >
                <Trans>重试</Trans>
              </Button>
            }
          />
        ) : (
          <StateView
            kind="loading"
            className="py-6"
            title={<Trans>加载中…</Trans>}
          />
        )}
      </SettingsGroup>

      {showSelectionGroup ? (
        <SettingsGroup title={t`划词翻译`}>
          <SelectionSetting />
          <SelectionPositionSetting />
        </SettingsGroup>
      ) : null}

      <SettingsGroup title={t`模型`}>
        <ModelManager
          controller={modelController}
          open={modelsOpen}
          onOpenChange={setModelsOpen}
          trigger={
            <SettingsEntry
              icon={Download}
              title={t`离线翻译模型`}
              description={t`下载、切换或管理本机离线模型`}
            />
          }
        />
      </SettingsGroup>
    </div>
  );
}
