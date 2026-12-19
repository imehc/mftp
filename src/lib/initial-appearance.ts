import {
  applyCjkFont,
  applyColorTheme,
  applyStoredThemeAndFonts,
  resolveCjkFont,
  resolveColorTheme,
} from "./color-theme";
import {
  applyDisplaySize,
  applyStoredDisplaySize,
  resolveDisplaySize,
} from "./display-size";

export type AppearanceMode = "system" | "light" | "dark";

export function resolveAppearanceMode(value: unknown): AppearanceMode {
  return value === "dark" || value === "light" ? value : "system";
}

export function readStoredAppearanceMode(): AppearanceMode {
  try {
    return resolveAppearanceMode(localStorage.getItem("theme"));
  } catch {
    return "system";
  }
}

export function applyAppearanceMode(mode: AppearanceMode) {
  const resolved =
    mode === "dark" || mode === "light"
      ? mode
      : window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light";
  const root = document.documentElement;
  root.classList.remove("light", "dark");
  root.classList.add(resolved);
  root.style.colorScheme = resolved;
  return resolved;
}

/** 将主应用广播或读取到的完整外观配置一次性应用到当前文档根元素。 */
export function applyAppearanceSnapshot(snapshot: {
  mode?: unknown;
  colorTheme?: unknown;
  cjkFont?: unknown;
  displaySize?: unknown;
}) {
  applyColorTheme(resolveColorTheme(snapshot.colorTheme));
  applyCjkFont(resolveCjkFont(snapshot.cjkFont));
  applyDisplaySize(resolveDisplaySize(snapshot.displaySize));
  applyAppearanceMode(resolveAppearanceMode(snapshot.mode));
}

export function restoreStoredAppearance() {
  applyStoredThemeAndFonts();
  applyStoredDisplaySize();
  applyStoredAppearance();
}

/** 与 next-themes 共用 theme 存储键，在 createRoot 前恢复明暗模式。 */
export function applyStoredAppearance() {
  applyAppearanceMode(readStoredAppearanceMode());
}
