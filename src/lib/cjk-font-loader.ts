import { isTauri } from "@tauri-apps/api/core";
import { create } from "zustand";

import type { CjkFont } from "~/lib/color-theme";
import * as ipc from "~/lib/ipc";

export type RemoteCjkFont = "kuaile" | "longcang" | "pixel";

export type RemoteCjkFontMeta = {
  readonly family: string;
  readonly weight: string;
  readonly sizeLabel: string;
  readonly urls: readonly string[];
};

const remoteCjkFontCatalog: Record<RemoteCjkFont, RemoteCjkFontMeta> = {
  kuaile: {
    family: "ZCOOL KuaiLe App",
    weight: "400",
    sizeLabel: "0.7 MB",
    urls: [
      "https://cdn.jsdelivr.net/npm/@fontsource/zcool-kuaile@5.3.1/files/zcool-kuaile-chinese-simplified-400-normal.woff2",
      "https://unpkg.com/@fontsource/zcool-kuaile@5.3.1/files/zcool-kuaile-chinese-simplified-400-normal.woff2",
    ],
  },
  longcang: {
    family: "Long Cang App",
    weight: "400",
    sizeLabel: "2.3 MB",
    urls: [
      "https://cdn.jsdelivr.net/npm/@fontsource/long-cang@5.3.1/files/long-cang-chinese-simplified-400-normal.woff2",
      "https://unpkg.com/@fontsource/long-cang@5.3.1/files/long-cang-chinese-simplified-400-normal.woff2",
    ],
  },
  pixel: {
    family: "Fusion Pixel App",
    weight: "400",
    sizeLabel: "0.3 MB",
    urls: [
      "https://cdn.jsdelivr.net/npm/@fontsource/fusion-pixel-8px-proportional-kr@5.3.1/files/fusion-pixel-8px-proportional-kr-latin-400-normal.woff2",
      "https://unpkg.com/@fontsource/fusion-pixel-8px-proportional-kr@5.3.1/files/fusion-pixel-8px-proportional-kr-latin-400-normal.woff2",
    ],
  },
};

export function isRemoteCjkFont(font: CjkFont): font is RemoteCjkFont {
  return font === "kuaile" || font === "longcang" || font === "pixel";
}

export function getRemoteCjkFontMeta(font: RemoteCjkFont): RemoteCjkFontMeta {
  return remoteCjkFontCatalog[font];
}

type RemoteCjkFontState = {
  cached: ReadonlySet<RemoteCjkFont>;
  setCached: (fonts: Iterable<RemoteCjkFont>) => void;
  markCached: (font: RemoteCjkFont) => void;
};

export const useRemoteCjkFontStore = create<RemoteCjkFontState>((set) => ({
  cached: new Set<RemoteCjkFont>(),
  setCached: (fonts) => set({ cached: new Set(fonts) }),
  markCached: (font) =>
    set((state) => {
      if (state.cached.has(font)) return state;
      const next = new Set(state.cached);
      next.add(font);
      return { cached: next };
    }),
}));

const loadedFonts = new Set<RemoteCjkFont>();
const inFlight = new Map<RemoteCjkFont, Promise<void>>();

function decodeBase64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

async function fetchFontBytesFromCdn(
  urls: readonly string[],
): Promise<ArrayBuffer> {
  let lastError: unknown;
  for (const url of urls) {
    try {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      return await response.arrayBuffer();
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError ?? new Error("Font download failed");
}

async function registerFontFace(
  meta: RemoteCjkFontMeta,
  source: ArrayBuffer | Uint8Array<ArrayBuffer>,
): Promise<void> {
  if (typeof FontFace === "undefined" || typeof document === "undefined") {
    return;
  }
  const face = new FontFace(meta.family, source, {
    style: "normal",
    weight: meta.weight,
    display: "swap",
  });
  const loaded = await face.load();
  document.fonts.add(loaded);
}

/**
 * 查询本地磁盘已缓存的可选中文字体，供设置页区分“已就绪”与“需下载”。
 */
export async function refreshCachedCjkFonts(): Promise<
  ReadonlySet<RemoteCjkFont>
> {
  if (!isTauri()) {
    return useRemoteCjkFontStore.getState().cached;
  }
  const ids = await ipc.cjkFontStatus();
  const valid = ids.filter((id): id is RemoteCjkFont =>
    isRemoteCjkFont(id as CjkFont),
  );
  useRemoteCjkFontStore.getState().setCached(valid);
  return useRemoteCjkFontStore.getState().cached;
}

/**
 * 按需加载可选中文字体：桌面/移动端经由 Rust 下载、校验并缓存到本地磁盘；
 * 浏览器预览模式直接从固定版本的 CDN 拉取。
 */
export function ensureCjkFontLoaded(font: CjkFont): Promise<void> {
  if (!isRemoteCjkFont(font) || loadedFonts.has(font)) {
    return Promise.resolve();
  }
  const pending = inFlight.get(font);
  if (pending) return pending;

  const meta = remoteCjkFontCatalog[font];
  const task = (async () => {
    const source = isTauri()
      ? decodeBase64ToBytes(await ipc.cjkFontLoad(font))
      : await fetchFontBytesFromCdn(meta.urls);
    await registerFontFace(meta, source);
    loadedFonts.add(font);
    useRemoteCjkFontStore.getState().markCached(font);
  })().finally(() => {
    inFlight.delete(font);
  });

  inFlight.set(font, task);
  return task;
}

export function resetCjkFontLoaderForTest() {
  loadedFonts.clear();
  inFlight.clear();
  useRemoteCjkFontStore.setState({ cached: new Set() });
}
