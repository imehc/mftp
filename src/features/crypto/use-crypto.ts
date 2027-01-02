import { useLingui } from "@lingui/react/macro";
import { useEffect, useState } from "react";

import {
  type CryptoAlgorithm,
  decodeHex,
  decodeJwt,
  digestShaAll,
  encodeHex,
  type JwtDecoded,
  SHA_VARIANTS,
  type ShaVariant,
  utf8ByteLength,
} from "./algorithms";
import { decodeBase64, encodeBase64 } from "./base64";

export type { CryptoAlgorithm, JwtDecoded, ShaVariant };

export function useCrypto() {
  const { t } = useLingui();
  const [algorithm, setAlgorithm] = useState<CryptoAlgorithm>("base64");
  const [mode, setMode] = useState<"encode" | "decode">("encode");
  const [urlSafe, setUrlSafe] = useState(false);
  const [uppercase, setUppercase] = useState(false);
  const [spacedHex, setSpacedHex] = useState(false);
  const [input, setInput] = useState("");
  const [shaState, setShaState] = useState<{
    input: string;
    digests: Record<ShaVariant, string> | null;
  } | null>(null);

  const variant = urlSafe ? "url-safe" : "standard";
  const isBidirectional =
    algorithm === "base64" || algorithm === "url" || algorithm === "hex";

  useEffect(() => {
    if (algorithm !== "sha" || !input) return;
    let cancelled = false;
    void digestShaAll(input, false)
      .then((digests) => {
        if (!cancelled) {
          setShaState({ input, digests });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setShaState({ input, digests: null });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [algorithm, input]);

  const activeSha =
    algorithm === "sha" && input && shaState?.input === input ? shaState : null;
  // 大小写只影响展示和复制，切换时沿用同一组摘要和可用状态。
  let shaDigests = activeSha?.digests ?? null;
  if (shaDigests && uppercase) {
    shaDigests = { ...shaDigests };
    for (const variant of SHA_VARIANTS) {
      shaDigests[variant] = shaDigests[variant].toUpperCase();
    }
  }

  let output = "";
  let error: string | null = null;
  let jwt: JwtDecoded | null = null;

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
  } else if (algorithm === "hex") {
    if (mode === "encode") {
      output = encodeHex(input, { uppercase, spaced: spacedHex });
    } else {
      const decoded = decodeHex(input);
      if (decoded.ok) output = decoded.value;
      else error = t`内容无效，无法解码`;
    }
  } else if (algorithm === "sha") {
    output = shaDigests?.["SHA-256"] ?? "";
    if (activeSha && !shaDigests) error = t`计算摘要失败`;
  } else if (algorithm === "jwt" && input.trim()) {
    const outcome = decodeJwt(input);
    if (outcome.ok) {
      jwt = outcome.value;
      output = outcome.value.payload;
    } else {
      error = t`JWT 格式无效，无法解析`;
    }
  }

  function swap() {
    if (!isBidirectional || error || !output) return;
    setInput(output);
    setMode(mode === "encode" ? "decode" : "encode");
  }

  return {
    algorithm,
    setAlgorithm,
    mode,
    setMode,
    isBidirectional,
    urlSafe,
    setUrlSafe,
    uppercase,
    setUppercase,
    spacedHex,
    setSpacedHex,
    input,
    setInput,
    inputBytes: utf8ByteLength(input),
    output,
    outputBytes: utf8ByteLength(output),
    shaDigests,
    jwt,
    error,
    swap,
  };
}
