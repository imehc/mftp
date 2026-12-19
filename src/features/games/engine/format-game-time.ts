import { formatClockDuration } from "~/lib/format";

/** 游戏有效用时使用分:秒，超过一小时保留累计分钟。 */
export function formatGameTime(ms: number): string {
  return formatClockDuration(ms / 1000, {
    showHours: false,
    fallback: "00:00",
  });
}
