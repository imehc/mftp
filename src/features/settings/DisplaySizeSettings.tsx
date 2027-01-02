import { useLingui } from "@lingui/react/macro";
import { Scaling } from "lucide-react";

import { displayScales, resolveDisplaySize } from "~/lib/display-size";
import { useSettingsStore } from "~/store/settings";

import SettingChoice from "./SettingChoice";

export default function DisplaySizeSettings() {
  const { t, i18n } = useLingui();
  const locales = i18n.locales ?? i18n.locale;
  const percentFormat = new Intl.NumberFormat(locales, { style: "percent" });
  const size = resolveDisplaySize(
    useSettingsStore((state) => state.displaySize),
  );
  const setSize = useSettingsStore((state) => state.setDisplaySize);
  const selected = size.mode === "system" ? "system" : String(size.scale);
  return (
    <SettingChoice
      id="settings-display"
      icon={Scaling}
      title={t`显示大小`}
      value={selected}
      onChange={(value) => {
        if (value === "system") setSize({ mode: "system", scale: 1 });
        else {
          const scale = displayScales.find((item) => String(item) === value);
          if (scale !== undefined) setSize({ mode: "manual", scale });
        }
      }}
      options={[
        { value: "system", label: t`跟随系统` },
        ...displayScales.map((scale) => ({
          value: String(scale),
          label: percentFormat.format(scale),
        })),
      ]}
    />
  );
}
