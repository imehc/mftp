export type ColorTheme = "default" | "paper" | "nordic" | "contrast";

/**
 * 界面字体：只提供含中文字形的预设，西文字形始终由 Geist 承担。
 * 中文字体预设同时联动正文与诗词字族。
 */
export type CjkFont = "system" | "wenkai" | "kuaile" | "longcang" | "pixel";

export type ThemeSwatches = {
  background: string;
  primary: string;
  accent: string;
  secondary: string;
};

export const colorThemes: ReadonlyArray<{
  value: ColorTheme;
  swatches: ThemeSwatches;
}> = [
  {
    value: "default",
    swatches: {
      background: "oklch(0.968 0.004 260)",
      primary: "oklch(0.515 0.165 268)",
      accent: "oklch(0.952 0.007 264)",
      secondary: "oklch(0.955 0.005 260)",
    },
  },
  {
    value: "paper",
    swatches: {
      background: "oklch(0.955 0.011 82)",
      primary: "oklch(0.51 0.125 54)",
      accent: "oklch(0.945 0.012 80)",
      secondary: "oklch(0.948 0.01 80)",
    },
  },
  {
    value: "nordic",
    swatches: {
      background: "oklch(0.956 0.01 215)",
      primary: "oklch(0.51 0.105 208)",
      accent: "oklch(0.942 0.012 215)",
      secondary: "oklch(0.948 0.01 215)",
    },
  },
  {
    value: "contrast",
    swatches: {
      background: "oklch(0.96 0 0)",
      primary: "oklch(0.38 0.18 264)",
      accent: "oklch(0.91 0 0)",
      secondary: "oklch(0.92 0 0)",
    },
  },
];

export const cjkFonts = [
  "system",
  "wenkai",
  "kuaile",
  "longcang",
  "pixel",
] as const satisfies ReadonlyArray<CjkFont>;

const colorThemeValues = new Set<string>(colorThemes.map((item) => item.value));
const cjkFontValues = new Set<string>(cjkFonts);

/** 旧版社区主题与历史别名平滑迁移到 4 套精调主题。 */
const legacyColorThemes: Record<string, ColorTheme> = {
  tiesen: "default",
  designbyte: "nordic",
  cyberpunk: "default",
  "mx-brutalist": "paper",
  blue: "default",
  emerald: "nordic",
  violet: "default",
  rose: "paper",
  amber: "paper",
  cyan: "nordic",
  "modern-minimal": "default",
  "clean-slate": "nordic",
  claude: "paper",
  caffeine: "paper",
  corporate: "default",
  "midnight-bloom": "default",
  "vs-code": "nordic",
  spotify: "nordic",
  perplexity: "nordic",
  nature: "paper",
  "pastel-dreams": "paper",
  "neo-brutalism": "contrast",
  "sunset-horizon": "paper",
  slack: "default",
  marshmallow: "paper",
};

export function isColorTheme(value: unknown): value is ColorTheme {
  return typeof value === "string" && colorThemeValues.has(value);
}

export function resolveColorTheme(value: unknown): ColorTheme {
  if (isColorTheme(value)) return value;
  if (typeof value === "string" && value in legacyColorThemes) {
    return legacyColorThemes[value];
  }
  return "default";
}

export function isCjkFont(value: unknown): value is CjkFont {
  return typeof value === "string" && cjkFontValues.has(value);
}

export function resolveCjkFont(value: unknown): CjkFont {
  return isCjkFont(value) ? value : "system";
}

export function applyColorTheme(theme: ColorTheme) {
  const root = document.documentElement;
  if (theme === "default") {
    root.removeAttribute("data-theme");
  } else {
    root.setAttribute("data-theme", theme);
  }
}

export function applyCjkFont(font: CjkFont) {
  const root = document.documentElement;
  if (font === "system") {
    root.removeAttribute("data-cjk");
  } else {
    root.setAttribute("data-cjk", font);
  }
}

/** 在 React 渲染前，从已持久化的设置中恢复主题 / 字体。 */
export function applyStoredThemeAndFonts() {
  try {
    const raw = localStorage.getItem("mftp-settings");
    const parsed = (raw ? JSON.parse(raw) : {}) as {
      state?: {
        colorTheme?: unknown;
        cjkFont?: unknown;
      };
    };
    applyColorTheme(resolveColorTheme(parsed.state?.colorTheme));
    applyCjkFont(resolveCjkFont(parsed.state?.cjkFont));
  } catch {
    // 忽略损坏的存储；React 完成 hydrate 后会重新应用。
  }
}
