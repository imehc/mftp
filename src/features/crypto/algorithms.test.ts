import { describe, expect, it } from "vitest";

import {
  decodeHex,
  decodeJwt,
  digestShaAll,
  encodeHex,
  utf8ByteLength,
} from "./algorithms";
import { encodeBase64 } from "./base64";

describe("加解密算法工具", () => {
  it("支持 Hex 大小写、空格分隔编码与空白容错解码", () => {
    expect(encodeHex("AB", { uppercase: true, spaced: true })).toBe("41 42");
    expect(encodeHex("你好")).toBe("e4bda0e5a5bd");
    expect(decodeHex("E4 BD A0 E5 A5 BD")).toEqual({ ok: true, value: "你好" });
    expect(decodeHex("abc")).toEqual({ ok: false });
    expect(utf8ByteLength("你好")).toBe(6);
  });

  it("支持同时计算多档 SHA 摘要并区分大小写", async () => {
    const lower = await digestShaAll("hello", false);
    expect(lower["SHA-256"]).toBe(
      "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824",
    );
    const upper = await digestShaAll("hello", true);
    expect(upper["SHA-256"]).toBe(lower["SHA-256"].toUpperCase());
  });

  it("解析 JWT 的 Header、Payload 与过期时间并兼容 Bearer 前缀", () => {
    const header = encodeBase64(
      JSON.stringify({ alg: "HS256", typ: "JWT" }),
      "url-safe",
    );
    const payload = encodeBase64(
      JSON.stringify({ sub: "u1", iat: 1700000000, exp: 1700003600 }),
      "url-safe",
    );
    if (!header.ok || !payload.ok) throw new Error("JWT 测试夹具编码失败");
    const token = `Bearer ${header.value}.${payload.value}.sig-part`;

    const active = decodeJwt(token, 1700001000 * 1000);
    expect(active.ok).toBe(true);
    if (active.ok) {
      expect(active.value.expired).toBe(false);
      expect(active.value.signature).toBe("sig-part");
      expect(active.value.payload).toContain('"sub": "u1"');
    }

    const expired = decodeJwt(token, 1700005000 * 1000);
    expect(expired.ok).toBe(true);
    if (expired.ok) {
      expect(expired.value.expired).toBe(true);
    }

    expect(decodeJwt("not-a-jwt")).toEqual({
      ok: false,
      error: "invalid-format",
    });
  });
});
