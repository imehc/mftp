import { useLingui } from "@lingui/react/macro";
import {
  Languages,
  Layers,
  Monitor,
  Moon,
  Palette,
  Sun,
  Type,
} from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { MaterialLayer } from "~/components/liquid-glass/surface/MaterialLayer";
import { localeLabels, localeOptions } from "~/i18n/locales";
import {
  ensureCjkFontLoaded,
  getRemoteCjkFontMeta,
  isRemoteCjkFont,
  refreshCachedCjkFonts,
  type RemoteCjkFont,
  useRemoteCjkFontStore,
} from "~/lib/cjk-font-loader";
import {
  type CjkFont,
  cjkFonts,
  colorThemes,
  resolveCjkFont,
  resolveColorTheme,
} from "~/lib/color-theme";
import { describeError } from "~/lib/errors";
import { materials, resolveMaterial } from "~/lib/material-theme";
import { useSettingsStore } from "~/store/settings";

import { materialOptions, themeOptions } from "./appearance-options";
import DisplaySizeSettings from "./DisplaySizeSettings";
import { fontOptionLabels } from "./font-options";
import SettingChoice from "./SettingChoice";
import { SettingsGroup } from "./SettingsEntry";

export default function AppearanceSettings() {
  const { t, i18n } = useLingui();
  const { theme, setTheme } = useTheme();
  const settings = useSettingsStore();
  const cachedFonts = useRemoteCjkFontStore((state) => state.cached);
  const [downloadingFont, setDownloadingFont] = useState<RemoteCjkFont | null>(
    null,
  );

  useEffect(() => {
    void refreshCachedCjkFonts().catch(() => undefined);
  }, []);

  const handleCjkFontChange = async (raw: string) => {
    const next: CjkFont = resolveCjkFont(raw);
    if (!isRemoteCjkFont(next)) {
      settings.setCjkFont(next);
      return;
    }
    setDownloadingFont(next);
    try {
      await ensureCjkFontLoaded(next);
      settings.setCjkFont(next);
    } catch (error) {
      toast.error(describeError(error, t));
    } finally {
      setDownloadingFont((current) => (current === next ? null : current));
    }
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
              <span>{i18n._(themeOptions[value].label)}</span>
            </span>
          ),
        }))}
      />
      <SettingChoice
        id="settings-material"
        preview={<MaterialLayer />}
        icon={Layers}
        title={t`材质`}
        value={settings.material}
        onChange={(value) => settings.setMaterial(resolveMaterial(value))}
        options={materials.map((value) => ({
          value,
          label: i18n._(materialOptions[value].label),
        }))}
      />
      <SettingChoice
        id="settings-font"
        icon={Type}
        title={t({ message: "字体", comment: "应用界面字体选择（中文字体）" })}
        value={settings.cjkFont}
        disabled={downloadingFont !== null}
        description={
          downloadingFont
            ? t({
                message: "正在下载并缓存字体包…",
                comment: "设置页按需下载可选中文字体时的状态提示",
              })
            : undefined
        }
        onChange={(value) => {
          void handleCjkFontChange(value);
        }}
        options={cjkFonts.map((value) => {
          const name = i18n._(fontOptionLabels[value]);
          if (isRemoteCjkFont(value) && !cachedFonts.has(value)) {
            const { sizeLabel } = getRemoteCjkFontMeta(value);
            return {
              value,
              label: (
                <span className="inline-flex items-center gap-1.5">
                  <span>{name}</span>
                  <span className="text-muted-foreground text-[11px] tabular-nums">
                    {sizeLabel}
                  </span>
                </span>
              ),
            };
          }
          return {
            value,
            label: name,
          };
        })}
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
