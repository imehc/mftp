import {
  applyCjkFont,
  applyColorTheme,
  resolveCjkFont,
  resolveColorTheme,
} from "./color-theme";
import { applyDisplaySize } from "./display-size";
import { applyMaterial } from "./material-theme";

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

type AppearanceSnapshot = {
  mode?: unknown;
  colorTheme?: unknown;
  material?: unknown;
  cjkFont?: unknown;
  displaySize?: unknown;
};

/** 将主应用广播或读取到的完整外观配置一次性应用到当前文档根元素。 */
export function applyAppearanceSnapshot(snapshot: AppearanceSnapshot) {
  applyMaterial(snapshot.material);
  applyColorTheme(resolveColorTheme(snapshot.colorTheme));
  applyCjkFont(resolveCjkFont(snapshot.cjkFont));
  applyDisplaySize(snapshot.displaySize);
  applyAppearanceMode(resolveAppearanceMode(snapshot.mode));
}

/** 在 createRoot 前恢复外观。与 next-themes 共用独立的明暗模式存储键。 */
export function restoreStoredAppearance() {
  let state: AppearanceSnapshot | undefined;
  try {
    const raw = localStorage.getItem("mftp-settings");
    if (raw) state = JSON.parse(raw)?.state;
  } catch {
    // 存储损坏或不可读时仍清理上一次的外观，明暗偏好独立恢复。
  }
  applyAppearanceSnapshot({ ...state, mode: readStoredAppearanceMode() });
}
