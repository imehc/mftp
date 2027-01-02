export const displayScales = [0.9, 1.1] as const;

export type DisplaySize = {
  mode: "system" | "manual";
  scale: (typeof displayScales)[number] | 1;
};

export function resolveDisplaySize(value: unknown): DisplaySize {
  const size =
    value && typeof value === "object"
      ? (value as { mode?: unknown; scale?: unknown })
      : {};
  const scale = displayScales.find((scale) => scale === size.scale);
  return size.mode === "manual" && scale !== undefined
    ? { mode: "manual", scale }
    : { mode: "system", scale: 1 };
}

export function applyDisplaySize(value: unknown) {
  const size = resolveDisplaySize(value);
  // 系统模式不计算设备倍率，保留浏览器/WebView 自己的默认字号与缩放。
  if (size.mode === "system")
    document.documentElement.style.removeProperty("--ui-scale");
  else
    document.documentElement.style.setProperty(
      "--ui-scale",
      String(size.scale),
    );
}
