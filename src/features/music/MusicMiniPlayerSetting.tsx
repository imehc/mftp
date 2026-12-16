import { useLingui } from "@lingui/react/macro";
import { PanelBottom } from "lucide-react";

import { isMusicEntryHidden } from "~/features/home/entries";
import SettingChoice from "~/features/settings/SettingChoice";
import { SettingsGroup } from "~/features/settings/SettingsEntry";
import { type MusicMiniPlayerMode, useSettingsStore } from "~/store/settings";

export function MusicMiniPlayerSetting() {
  const { t } = useLingui();
  const hiddenCategories = useSettingsStore(
    (state) => state.hiddenHomeCategories,
  );
  const visibility = useSettingsStore((state) => state.homeEntryVisibility);
  const mode = useSettingsStore((state) => state.musicMiniPlayerMode);
  const setMode = useSettingsStore((state) => state.setMusicMiniPlayerMode);

  if (isMusicEntryHidden(hiddenCategories, visibility)) return null;

  return (
    <SettingChoice
      id="settings-music-mini-player"
      icon={PanelBottom}
      title={t`迷你播放器`}
      value={mode}
      onChange={(value) => setMode(value as MusicMiniPlayerMode)}
      options={[
        { value: "active", label: t`播放后显示` },
        { value: "always", label: t`始终显示` },
        { value: "music-only", label: t`仅在音乐页显示` },
      ]}
    />
  );
}

export function MusicSettingsGroup() {
  const { t } = useLingui();
  const hiddenCategories = useSettingsStore(
    (state) => state.hiddenHomeCategories,
  );
  const visibility = useSettingsStore((state) => state.homeEntryVisibility);

  if (isMusicEntryHidden(hiddenCategories, visibility)) return null;

  return (
    <SettingsGroup title={t`音乐`}>
      <MusicMiniPlayerSetting />
    </SettingsGroup>
  );
}
