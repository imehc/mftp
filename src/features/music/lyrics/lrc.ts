export interface LyricLine {
  /** 秒为单位的时间戳；纯文本无时间戳歌词为 null。 */
  time: number | null;
  text: string;
  /** 同时间戳的第二行（常为双语翻译）。 */
  translation?: string;
}

export interface ParsedLyrics {
  synced: boolean;
  offsetMs: number;
  lines: LyricLine[];
}

const TIMESTAMP_RE = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
const OFFSET_RE = /^\[offset:\s*([+-]?\d+)\s*\]$/i;
const META_TAG_RE = /^\[[a-z]{2,8}:[^\]]*\]$/i;

function parseTimeTag(
  minutes: string,
  seconds: string,
  fraction?: string,
): number {
  const m = Number(minutes);
  const s = Number(seconds);
  if (!fraction) return m * 60 + s;
  const ms =
    fraction.length === 1
      ? Number(fraction) * 100
      : fraction.length === 2
        ? Number(fraction) * 10
        : Number(fraction.slice(0, 3));
  return m * 60 + s + ms / 1000;
}

/** 解析标准 LRC 文本（支持同行多时间戳、双语同时间戳合并、全局 offset 与纯文本降级）。 */
export function parseLrc(raw: string): ParsedLyrics {
  let offsetMs = 0;
  const timed: { time: number; text: string; order: number }[] = [];
  const plain: string[] = [];
  let order = 0;

  for (const rawLine of raw.replace(/\r\n?/g, "\n").split("\n")) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    const offsetMatch = OFFSET_RE.exec(trimmed);
    if (offsetMatch) {
      const parsed = Number(offsetMatch[1]);
      if (Number.isFinite(parsed)) offsetMs = parsed;
      continue;
    }

    const times: number[] = [];
    TIMESTAMP_RE.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = TIMESTAMP_RE.exec(trimmed)) !== null) {
      times.push(parseTimeTag(match[1], match[2], match[3]));
    }

    if (times.length > 0) {
      const text = trimmed.replace(TIMESTAMP_RE, "").trim();
      if (!text) continue;
      for (const time of times) {
        timed.push({ time, text, order: order++ });
      }
    } else if (!META_TAG_RE.test(trimmed)) {
      plain.push(trimmed);
    }
  }

  if (timed.length > 0) {
    timed.sort((a, b) => a.time - b.time || a.order - b.order);
    const merged: LyricLine[] = [];
    for (const item of timed) {
      const prev = merged.at(-1);
      if (
        prev &&
        prev.time !== null &&
        Math.abs(prev.time - item.time) < 0.01 &&
        !prev.translation &&
        prev.text !== item.text
      ) {
        prev.translation = item.text;
      } else {
        merged.push({ time: item.time, text: item.text });
      }
    }
    return { synced: true, offsetMs, lines: merged };
  }

  return {
    synced: false,
    offsetMs: 0,
    lines: plain.map((text) => ({ time: null, text })),
  };
}

/** 定位当前播放时间对应的激活歌词行索引；未到第一句时返回 -1。 */
export function findActiveLyricIndex(
  lines: readonly LyricLine[],
  positionSeconds: number,
  offsetMs = 0,
): number {
  const effective = positionSeconds + offsetMs / 1000;
  let lo = 0;
  let hi = lines.length - 1;
  let result = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    const t = lines[mid]?.time;
    if (t === null || t === undefined) return -1;
    if (t <= effective + 0.05) {
      result = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return result;
}

/** 提取候选歌词前 2 句纯文本用于列表预览。 */
export function previewLyricsLines(
  syncedLyrics?: string | null,
  plainLyrics?: string | null,
): string {
  const source = syncedLyrics || plainLyrics || "";
  if (!source.trim()) return "";
  const parsed = parseLrc(source);
  return parsed.lines
    .slice(0, 2)
    .map((line) => line.text)
    .join(" / ");
}

const NOISE_BRACKETS = /[【「『[][^】」』\]]*[】」』\]]/g;
const NOISE_PARENS =
  /[（(][^）)]*(?:MV|Live|现场|完整版|无损|纯享|高清|Hi-?Res|4K|Official|Audio|Lyrics?|官方|翻唱|Cover|伴奏|动态歌词)[^）)]*[）)]/gi;
const NOISE_WORDS =
  /\b(?:Official\s+Music\s+Video|Official\s+Video|Music\s+Video|MV|Hi-?Res|FLAC|4K|60fps|Lyrics?)\b/gi;

/** 为手动搜索歌词智能预填歌名与歌手：已自定义则直接沿用，未自定义则清洗 B 站标题噪音。 */
export function suggestLyricsQuery(
  title: string,
  creator: string,
  isCustomRenamed: boolean,
): { title: string; artist: string } {
  if (isCustomRenamed) {
    return { title: title.trim(), artist: creator.trim() };
  }
  const cleaned = title
    .replace(NOISE_BRACKETS, " ")
    .replace(NOISE_PARENS, " ")
    .replace(NOISE_WORDS, " ")
    .replace(/《([^》]+)》/g, " $1 ")
    .replace(/\s+/g, " ")
    .trim();

  const base = cleaned || title.trim();
  const split = base.match(/^(.+?)\s*[-—–]\s*(.+)$/);
  if (split) {
    const left = split[1].trim();
    const right = split[2].trim();
    if (left && right) {
      return { title: right, artist: left };
    }
  }
  return { title: base, artist: "" };
}
