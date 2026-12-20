export interface LyricLine {
  /** 秒为单位的时间戳；纯文本无时间戳歌词为 null。 */
  time: number | null;
  text: string;
  /** 同时间戳的第二行（常为双语翻译）。 */
  translation?: string;
}

export interface LyricCredit {
  /** 角色或字段名（如「作词」「作曲」「编曲」），无明确前缀时为空。 */
  label?: string;
  /** 对应人员或说明值。 */
  value: string;
  /** 原始单行文本。 */
  raw: string;
  /** 是否属于默认优先展示的核心制作信息（歌手/演唱/作词/作曲/编曲/制作人）。 */
  primary: boolean;
}

export interface ParsedLyrics {
  synced: boolean;
  offsetMs: number;
  credits: LyricCredit[];
  lines: LyricLine[];
}

const TIMESTAMP_RE = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
const OFFSET_RE = /^\[offset:\s*([+-]?\d+)\s*\]$/i;
const META_TAG_RE = /^\[[a-z]{2,8}:[^\]]*\]$/i;

/** 仅允许在前置区间识别的常见音乐制作人员/版权字段（中英文及复合角色如「词/曲」）。 */
const CREDIT_ROLE_TOKEN =
  "(?:歌手|演唱|原唱|主唱|翻唱|合唱|和声(?:编写|设计|演唱)?|合音|伴唱|作词|填词|词曲|词|作曲|曲|编曲|制作人|制作(?:团队|统筹)?|监制|总策划|策划|统筹|企划|出品人?|发行(?:方|公司)?|唱片(?:公司)?|版权(?:方)?|录音(?:师|室|棚)?|混音(?:师|室|棚)?|母带(?:后期)?(?:处理)?(?:工程师|师)?|人声(?:编辑|录制|录音)?|修音|吉他|电吉他|木吉他|贝斯|鼓|钢琴|键盘|弦乐(?:编写|监制|团)?|小提琴|大提琴|笛子|二胡|古筝|琵琶|萨克斯|乐器|音乐总监|文案|封面(?:设计)?|海报|视觉|鸣谢|OP|SP|Vocal|Vocals|Singer|Artist|Performer|Lyricist|Lyrics?|Composer|Composed|Arrangement|Arranged|Producer|Produced|Mixing|Mixed|Mastering|Mastered|Recording|Recorded|Guitar|Bass|Drums|Piano|Keyboard|Strings|Studio|Label)";

const CREDIT_COLON_RE = new RegExp(
  `^(${CREDIT_ROLE_TOKEN}(?:\\s*[/、&·]\\s*${CREDIT_ROLE_TOKEN})*)\\s*[:：]\\s*(.+)$`,
  "i",
);

const CREDIT_BY_RE =
  /^(Lyrics?|Music|Composed|Arranged|Produced|Written|Mixed|Mastered|Performed)\s+by\s*[:：]?\s*(.+)$/i;

const PRIMARY_ROLE_RE =
  /^(?:歌手|演唱|原唱|主唱|作词|填词|词曲|词|作曲|曲|编曲|制作人|vocal|vocals|singer|artist|performer|lyricist|lyrics?|composer|composed|written|arrangement|arranged|producer|produced)/i;

const OPENING_TITLE_ARTIST_RE = /^.{1,40}\s+[-—–]\s+.{1,40}$/;

const MAX_LEADING_CREDIT_SECONDS = 45;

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

function matchCreditLine(
  text: string,
  allowTitleBanner: boolean,
): LyricCredit | null {
  const colon = CREDIT_COLON_RE.exec(text);
  if (colon) {
    const label = colon[1].trim();
    const value = colon[2].trim();
    if (!value) return null;
    return {
      label,
      value,
      raw: text,
      primary: PRIMARY_ROLE_RE.test(label),
    };
  }

  const byMatch = CREDIT_BY_RE.exec(text);
  if (byMatch) {
    const label = `${byMatch[1].trim()} by`;
    const value = byMatch[2].trim();
    if (!value) return null;
    return {
      label,
      value,
      raw: text,
      primary: PRIMARY_ROLE_RE.test(label),
    };
  }

  if (allowTitleBanner && OPENING_TITLE_ARTIST_RE.test(text)) {
    return {
      value: text,
      raw: text,
      primary: true,
    };
  }

  return null;
}

interface RawLyricItem {
  time: number | null;
  text: string;
}

/** 仅拆分第一句正文歌词之前的前置制作信息；若全部行都被识别为信息则兜底保留为正文。 */
function splitLeadingCredits(items: RawLyricItem[]): {
  credits: LyricCredit[];
  body: RawLyricItem[];
} {
  const credits: LyricCredit[] = [];
  const seen = new Set<string>();
  let cursor = 0;

  while (cursor < items.length) {
    const current = items[cursor];
    if (current.time !== null && current.time > MAX_LEADING_CREDIT_SECONDS) {
      break;
    }

    let allowBanner = false;
    if (cursor === 0 && (current.time === null || current.time <= 3)) {
      const next = items[1];
      const nextIsCredit = next
        ? matchCreditLine(next.text, false) !== null
        : false;
      allowBanner =
        nextIsCredit || (current.time !== null && current.time <= 1.5);
    }

    const credit = matchCreditLine(current.text, allowBanner);
    if (!credit) break;

    if (!seen.has(credit.raw)) {
      seen.add(credit.raw);
      credits.push(credit);
    }
    cursor += 1;
  }

  const body = items.slice(cursor);
  if (body.length === 0 && credits.length > 0) {
    return { credits: [], body: items };
  }
  return { credits, body };
}

/** 挑选折叠状态下展示的核心制作信息，优先保留演唱/作词/作曲/编曲等字段。 */
export function selectPreviewCredits(
  credits: readonly LyricCredit[],
  limit = 4,
): LyricCredit[] {
  if (credits.length <= limit) return [...credits];
  const primary = credits.filter((item) => item.primary);
  if (primary.length >= limit) return primary.slice(0, limit);
  const picked = [...primary];
  for (const item of credits) {
    if (picked.length >= limit) break;
    if (!item.primary) picked.push(item);
  }
  return picked;
}

/** 解析标准 LRC 文本（支持同行多时间戳、前置制作信息分离、双语同时间戳合并、全局 offset 与纯文本降级）。 */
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
    const { credits, body } = splitLeadingCredits(
      timed.map((item) => ({ time: item.time, text: item.text })),
    );
    const merged: LyricLine[] = [];
    for (const item of body) {
      const prev = merged.at(-1);
      if (
        prev &&
        prev.time !== null &&
        item.time !== null &&
        Math.abs(prev.time - item.time) < 0.01 &&
        !prev.translation &&
        prev.text !== item.text
      ) {
        prev.translation = item.text;
      } else {
        merged.push({ time: item.time, text: item.text });
      }
    }
    return { synced: true, offsetMs, credits, lines: merged };
  }

  const { credits, body } = splitLeadingCredits(
    plain.map((text) => ({ time: null, text })),
  );
  return {
    synced: false,
    offsetMs: 0,
    credits,
    lines: body.map((item) => ({ time: null, text: item.text })),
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

/** 提取候选歌词前 2 句正文纯文本用于列表预览（自动跳过前置制作信息）。 */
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

/** 将激活歌词行以强缓出曲线平滑滚动至容器垂直居中；返回取消函数以便手动滚动或卸载时中断。 */
export function animateCenterScroll(
  container: HTMLElement,
  target: HTMLElement,
  immediate: boolean,
  durationMs = 460,
): () => void {
  const containerRect = container.getBoundingClientRect();
  const elRect = target.getBoundingClientRect();
  const maxScroll = Math.max(
    0,
    container.scrollHeight - container.clientHeight,
  );
  const targetTop = Math.min(
    maxScroll,
    Math.max(
      0,
      container.scrollTop +
        (elRect.top - containerRect.top) -
        (container.clientHeight - elRect.height) / 2,
    ),
  );
  const startTop = container.scrollTop;
  const distance = targetTop - startTop;

  if (immediate || Math.abs(distance) < 1) {
    container.scrollTop = targetTop;
    return () => {};
  }

  let rafId: number | null = null;
  const startTime = performance.now();

  const step = (now: number) => {
    const progress = Math.min(1, (now - startTime) / durationMs);
    const eased = 1 - Math.pow(1 - progress, 3);
    container.scrollTop = startTop + distance * eased;
    if (progress < 1) {
      rafId = window.requestAnimationFrame(step);
    } else {
      rafId = null;
    }
  };

  rafId = window.requestAnimationFrame(step);

  return () => {
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
  };
}
