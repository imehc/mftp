import { useLingui } from "@lingui/react/macro";
import { useState } from "react";

import { decodeBase64, encodeBase64 } from "./base64";

export type CryptoAlgorithm = "base64" | "url" | "hex";

function encodeHex(text: string): string {
  const bytes = new TextEncoder().encode(text);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
    "",
  );
}

function decodeHex(text: string): { ok: true; value: string } | { ok: false } {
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

export function useCrypto() {
  const { t } = useLingui();
  const [algorithm, setAlgorithm] = useState<CryptoAlgorithm>("base64");
  const [mode, setMode] = useState<"encode" | "decode">("encode");
  const [urlSafe, setUrlSafe] = useState(false);
  const [input, setInput] = useState("");
  const variant = urlSafe ? "url-safe" : "standard";

  let output = "";
  let error: string | null = null;

  if (algorithm === "base64") {
    const outcome =
      mode === "encode"
        ? encodeBase64(input, variant)
        : decodeBase64(input, variant);
    if (outcome.ok) output = outcome.value;
    else
      error =
        outcome.error === "invalid-base64"
          ? t`内容无效，无法解码`
          : t`编码失败`;
  } else if (algorithm === "url") {
    try {
      output =
        mode === "encode"
          ? encodeURIComponent(input)
          : decodeURIComponent(input);
    } catch {
      error = t`内容无效，无法解码`;
    }
  } else if (mode === "encode") {
    output = encodeHex(input);
  } else {
    const decoded = decodeHex(input);
    if (decoded.ok) output = decoded.value;
    else error = t`内容无效，无法解码`;
  }

  function swap() {
    if (error || !output) return;
    setInput(output);
    setMode(mode === "encode" ? "decode" : "encode");
  }

  return {
    algorithm,
    setAlgorithm,
    mode,
    setMode,
    urlSafe,
    setUrlSafe,
    input,
    setInput,
    output,
    error,
    swap,
  };
}
