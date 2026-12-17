export const SETTINGS_PANELS = [
  "ai",
  "data",
  "features",
  "mcp",
  "translation",
  "about",
] as const;

export type SettingsPanelId = (typeof SETTINGS_PANELS)[number];

export function isSettingsPanelId(value: unknown): value is SettingsPanelId {
  return (
    typeof value === "string" &&
    (SETTINGS_PANELS as readonly string[]).includes(value)
  );
}
