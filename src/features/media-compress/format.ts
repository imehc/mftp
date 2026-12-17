import { formatClockDuration } from "~/lib/format";

// 媒体压缩专用工具；通用的文件选择 / 保存与路径工具在 ~/lib/files，
// 字节与时钟时长格式化在 ~/lib/format。

export function formatDuration(seconds: number): string {
  return formatClockDuration(seconds);
}

/** 正数表示比原文件小；负数表示更大；未知为 null。 */
export function sizeDeltaPercent(
  originalBytes: number,
  resultBytes: number,
): number | null {
  if (
    !Number.isFinite(originalBytes) ||
    !Number.isFinite(resultBytes) ||
    originalBytes <= 0
  ) {
    return null;
  }
  return Math.round(((originalBytes - resultBytes) / originalBytes) * 100);
}
