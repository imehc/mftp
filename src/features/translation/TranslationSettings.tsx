import { Trans, useLingui } from "@lingui/react/macro";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { History, Languages } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import type { TranslationPreferences } from "~/bindings";
import { Switch } from "~/components/ui/switch";
import SettingChoice from "~/features/settings/SettingChoice";
import SettingsControl from "~/features/settings/SettingsControl";
import { SettingsGroup } from "~/features/settings/SettingsEntry";
import {
  SelectionPositionSetting,
  SelectionSetting,
} from "~/features/translation/selection/integration";
import { describeError } from "~/lib/errors";
import { translationPreferences, translationPreferencesSave } from "~/lib/ipc";
import { ipcQuery, queryScopeGuard } from "~/lib/query-client";

import { languages } from "./languages";

const preferencesQuery = ipcQuery(
  ["translation", "preferences"],
  translationPreferences,
);

export default function TranslationSettings() {
  const { t, i18n } = useLingui();
  const client = useQueryClient();
  const query = useQuery(preferencesQuery);
  const [saving, setSaving] = useState(false);
  const prefs = query.data;
  const options = languages
    .filter((lang) => lang.value !== "auto")
    .map((lang) => ({ value: lang.value, label: i18n._(lang.label) }));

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
    <div className="grid gap-4">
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
              icon={Languages}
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
          <p role="alert">{describeError(query.error, t)}</p>
        ) : (
          <p role="status">
            <Trans>加载中…</Trans>
          </p>
        )}
        <SelectionSetting />
        <SelectionPositionSetting />
      </SettingsGroup>
    </div>
  );
}
