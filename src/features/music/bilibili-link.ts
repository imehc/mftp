const BARE_BVID = /^BV[0-9A-Za-z]{10}$/;
const BILIBILI_URL_BVID =
  /(?:https?:\/\/)?(?:www\.|m\.)?bilibili\.com\/video\/(BV[0-9A-Za-z]{10})(?=[/?#\s]|$)/i;

/** 识别单独粘贴的 BV 号或包含 B站视频链接的分享文本，返回标准 BV 号。 */
export function extractBilibiliVideoId(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  if (BARE_BVID.test(value)) return value;
  const matched = BILIBILI_URL_BVID.exec(value);
  return matched ? matched[1] : null;
}
