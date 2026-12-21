// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { isTauriMock, cjkFontLoadMock, cjkFontStatusMock } = vi.hoisted(() => ({
  isTauriMock: vi.fn<() => boolean>(),
  cjkFontLoadMock: vi.fn<(font: string) => Promise<string>>(),
  cjkFontStatusMock: vi.fn<() => Promise<string[]>>(),
}));

vi.mock("@tauri-apps/api/core", () => ({
  isTauri: () => isTauriMock(),
}));

vi.mock("~/lib/ipc", () => ({
  cjkFontLoad: (font: string) => cjkFontLoadMock(font),
  cjkFontStatus: () => cjkFontStatusMock(),
}));

import {
  ensureCjkFontLoaded,
  isRemoteCjkFont,
  refreshCachedCjkFonts,
  resetCjkFontLoaderForTest,
  useRemoteCjkFontStore,
} from "./cjk-font-loader";

class FakeFontFace {
  readonly family: string;
  readonly source: ArrayBuffer | Uint8Array;
  readonly descriptors?: FontFaceDescriptors;

  constructor(
    family: string,
    source: ArrayBuffer | Uint8Array,
    descriptors?: FontFaceDescriptors,
  ) {
    this.family = family;
    this.source = source;
    this.descriptors = descriptors;
  }

  async load() {
    return this;
  }
}

describe("cjk-font-loader", () => {
  const addedFaces: FakeFontFace[] = [];
  const originalFontFace = globalThis.FontFace;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    resetCjkFontLoaderForTest();
    addedFaces.length = 0;
    isTauriMock.mockReset();
    cjkFontLoadMock.mockReset();
    cjkFontStatusMock.mockReset();
    vi.stubGlobal("FontFace", FakeFontFace);
    Object.defineProperty(document, "fonts", {
      configurable: true,
      value: {
        add: (face: FakeFontFace) => {
          addedFaces.push(face);
        },
      },
    });
  });

  afterEach(() => {
    vi.stubGlobal("FontFace", originalFontFace);
    vi.stubGlobal("fetch", originalFetch);
  });

  it("identifies only optional fonts as remote", () => {
    expect(isRemoteCjkFont("system")).toBe(false);
    expect(isRemoteCjkFont("wenkai")).toBe(false);
    expect(isRemoteCjkFont("kuaile")).toBe(true);
    expect(isRemoteCjkFont("longcang")).toBe(true);
    expect(isRemoteCjkFont("pixel")).toBe(true);
  });

  it("skips IPC for bundled and system fonts", async () => {
    isTauriMock.mockReturnValue(true);
    await ensureCjkFontLoaded("system");
    await ensureCjkFontLoaded("wenkai");
    expect(cjkFontLoadMock).not.toHaveBeenCalled();
    expect(addedFaces).toHaveLength(0);
  });

  it("loads remote font via Tauri IPC, deduplicates concurrent calls, and marks cached", async () => {
    isTauriMock.mockReturnValue(true);
    cjkFontLoadMock.mockResolvedValue(btoa("woff2-bytes"));

    await Promise.all([
      ensureCjkFontLoaded("kuaile"),
      ensureCjkFontLoaded("kuaile"),
    ]);
    await ensureCjkFontLoaded("kuaile");

    expect(cjkFontLoadMock).toHaveBeenCalledTimes(1);
    expect(cjkFontLoadMock).toHaveBeenCalledWith("kuaile");
    expect(addedFaces).toHaveLength(1);
    expect(addedFaces[0]?.family).toBe("ZCOOL KuaiLe App");
    expect(useRemoteCjkFontStore.getState().cached.has("kuaile")).toBe(true);
  });

  it("allows retry after a failed load", async () => {
    isTauriMock.mockReturnValue(true);
    cjkFontLoadMock
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(btoa("ok"));

    await expect(ensureCjkFontLoaded("pixel")).rejects.toThrow("offline");
    await ensureCjkFontLoaded("pixel");

    expect(cjkFontLoadMock).toHaveBeenCalledTimes(2);
    expect(addedFaces[0]?.family).toBe("Fusion Pixel App");
  });

  it("falls back to secondary CDN mirror in browser preview mode", async () => {
    isTauriMock.mockReturnValue(false);
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new Error("primary down"))
      .mockResolvedValueOnce({
        ok: true,
        arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
      } as Response);
    vi.stubGlobal("fetch", fetchMock);

    await ensureCjkFontLoaded("longcang");

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(addedFaces[0]?.family).toBe("Long Cang App");
  });

  it("hydrates cached font status from Tauri backend", async () => {
    isTauriMock.mockReturnValue(true);
    cjkFontStatusMock.mockResolvedValue(["kuaile", "unknown", "pixel"]);

    const cached = await refreshCachedCjkFonts();

    expect([...cached]).toEqual(["kuaile", "pixel"]);
  });
});
