import { useLingui } from "@lingui/react/macro";
import { Languages, Monitor, Moon, Palette, Sun, Type } from "lucide-react";
import { useTheme } from "next-themes";

import { localeLabels, localeOptions } from "~/i18n/locales";
import {
  cjkFonts,
  type ColorTheme,
  colorThemes,
  resolveCjkFont,
  resolveColorTheme,
} from "~/lib/color-theme";
import { useSettingsStore } from "~/store/settings";

import DisplaySizeSettings from "./DisplaySizeSettings";
import { fontOptionLabels } from "./font-options";
import SettingChoice from "./SettingChoice";
import { SettingsGroup } from "./SettingsEntry";

export default function AppearanceSettings() {
  const { t, i18n } = useLingui();
  const { theme, setTheme } = useTheme();
  const settings = useSettingsStore();

  const themeLabels: Record<ColorTheme, string> = {
    default: t`默认`,
    paper: t({ message: "暖纸", comment: "暖色纸张配色主题" }),
    nordic: t({ message: "峡湾", comment: "冷静青灰配色主题" }),
    contrast: t({ message: "高对比", comment: "高对比无障碍配色主题" }),
  };

  return (
    <SettingsGroup title={t`外观与语言`}>
      <SettingChoice
        id="settings-appearance"
        icon={Monitor}
        title={t`外观`}
        value={theme ?? "system"}
        onChange={setTheme}
        options={[
          {
            value: "system",
            label: (
              <span className="inline-flex items-center gap-2">
                <Monitor
                  aria-hidden
                  className="text-muted-foreground size-3.5"
                />
                <span>{t`跟随系统`}</span>
              </span>
            ),
          },
          {
            value: "light",
            label: (
              <span className="inline-flex items-center gap-2">
                <Sun aria-hidden className="text-muted-foreground size-3.5" />
                <span>{t({ message: "浅色", comment: "应用外观模式" })}</span>
              </span>
            ),
          },
          {
            value: "dark",
            label: (
              <span className="inline-flex items-center gap-2">
                <Moon aria-hidden className="text-muted-foreground size-3.5" />
                <span>{t({ message: "深色", comment: "应用外观模式" })}</span>
              </span>
            ),
          },
        ]}
      />
      <SettingChoice
        id="settings-theme"
        icon={Palette}
        title={t({ message: "主题", comment: "应用配色主题选择" })}
        value={settings.colorTheme}
        onChange={(value) => settings.setColorTheme(resolveColorTheme(value))}
        options={colorThemes.map(({ value, swatches }) => ({
          value,
          label: (
            <span className="inline-flex items-center gap-2">
              <span
                aria-hidden
                className="border-border inline-flex size-3.5 shrink-0 items-center justify-center rounded-full border"
                style={{ backgroundColor: swatches.background }}
              >
                <span
                  className="size-1.5 rounded-full"
                  style={{ backgroundColor: swatches.primary }}
                />
              </span>
              <span>{themeLabels[value]}</span>
            </span>
          ),
        }))}
      />
      <SettingChoice
        id="settings-font"
        icon={Type}
        title={t({ message: "字体", comment: "应用界面字体选择（中文字体）" })}
        value={settings.cjkFont}
        onChange={(value) => settings.setCjkFont(resolveCjkFont(value))}
        options={cjkFonts.map((value) => ({
          value,
          label: i18n._(fontOptionLabels[value]),
        }))}
      />
      <DisplaySizeSettings />
      <SettingChoice
        id="settings-locale"
        icon={Languages}
        title={t`语言`}
        value={settings.locale}
        onChange={(value) => {
          const locale = localeOptions.find((option) => option === value);
          if (locale) settings.setLocale(locale);
        }}
        options={localeOptions.map((value) => ({
          value,
          label: i18n._(localeLabels[value]),
        }))}
      />
    </SettingsGroup>
  );
}
