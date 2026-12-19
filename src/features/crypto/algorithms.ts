import { decodeBase64 } from "./base64";

export type CryptoAlgorithm = "base64" | "url" | "hex" | "sha" | "jwt";

export type ShaVariant = "SHA-1" | "SHA-256" | "SHA-384" | "SHA-512";

export const SHA_VARIANTS: readonly ShaVariant[] = [
  "SHA-256",
  "SHA-512",
  "SHA-384",
  "SHA-1",
];

export interface JwtDecoded {
  header: string;
  payload: string;
  signature: string;
  issuedAt: number | null;
  expiresAt: number | null;
  notBefore: number | null;
  expired: boolean;
}

export type JwtOutcome =
  | { ok: true; value: JwtDecoded }
  | { ok: false; error: "invalid-format" | "invalid-json" };

export function utf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

export function encodeHex(
  text: string,
  options: { uppercase?: boolean; spaced?: boolean } = {},
): string {
  const bytes = new TextEncoder().encode(text);
  const parts = Array.from(bytes, (byte) => {
    const hex = byte.toString(16).padStart(2, "0");
    return options.uppercase ? hex.toUpperCase() : hex;
  });
  return parts.join(options.spaced ? " " : "");
}

export function decodeHex(
  text: string,
): { ok: true; value: string } | { ok: false } {
  const cleaned = text.replace(/\s+/g, "");
  if (!cleaned) return { ok: true, value: "" };
  if (cleaned.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(cleaned)) {
    return { ok: false };
  }
  const bytes = new Uint8Array(cleaned.length / 2);
  for (let i = 0; i < cleaned.length; i += 2) {
    bytes[i / 2] = Number.parseInt(cleaned.slice(i, i + 2), 16);
  }
  try {
    return {
      ok: true,
      value: new TextDecoder("utf-8", { fatal: true }).decode(bytes),
    };
  } catch {
    return { ok: false };
  }
}

export async function digestShaAll(
  text: string,
  uppercase: boolean,
): Promise<Record<ShaVariant, string>> {
  const bytes = new TextEncoder().encode(text);
  const entries = await Promise.all(
    SHA_VARIANTS.map(async (variant) => {
      const buffer = await globalThis.crypto.subtle.digest(variant, bytes);
      const hex = Array.from(new Uint8Array(buffer), (byte) =>
        byte.toString(16).padStart(2, "0"),
      ).join("");
      return [variant, uppercase ? hex.toUpperCase() : hex] as const;
    }),
  );
  return Object.fromEntries(entries) as Record<ShaVariant, string>;
}

function numericClaim(
  record: Record<string, unknown>,
  key: string,
): number | null {
  const value = record[key];
  return typeof value === "number" && Number.isFinite(value)
    ? value * 1000
    : null;
}

export function decodeJwt(input: string, nowMs = Date.now()): JwtOutcome {
  const trimmed = input.trim().replace(/^Bearer\s+/i, "");
  const parts = trimmed.split(".");
  if (parts.length !== 3 || !parts[0] || !parts[1]) {
    return { ok: false, error: "invalid-format" };
  }
  const headerDecoded = decodeBase64(parts[0], "url-safe");
  const payloadDecoded = decodeBase64(parts[1], "url-safe");
  if (!headerDecoded.ok || !payloadDecoded.ok) {
    return { ok: false, error: "invalid-format" };
  }
  try {
    const headerObj = JSON.parse(headerDecoded.value) as unknown;
    const payloadObj = JSON.parse(payloadDecoded.value) as unknown;
    const claims =
      payloadObj && typeof payloadObj === "object" && !Array.isArray(payloadObj)
        ? (payloadObj as Record<string, unknown>)
        : {};
    const expiresAt = numericClaim(claims, "exp");
    const issuedAt = numericClaim(claims, "iat");
    const notBefore = numericClaim(claims, "nbf");
    return {
      ok: true,
      value: {
        header: JSON.stringify(headerObj, null, 2),
        payload: JSON.stringify(payloadObj, null, 2),
        signature: parts[2],
        issuedAt,
        expiresAt,
        notBefore,
        expired: expiresAt !== null && expiresAt <= nowMs,
      },
    };
  } catch {
    return { ok: false, error: "invalid-json" };
  }
}
