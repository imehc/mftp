// @vitest-environment happy-dom

import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MotionProvider } from "~/components/motion";
import { copyPlainText } from "~/lib/clipboard";
import { isDesktopPlatform } from "~/lib/platform";
import { useDesktopLayout } from "~/lib/use-desktop-layout";
import { useSettingsStore } from "~/store/settings";

import * as algorithms from "./algorithms";
import CryptoTool from "./CryptoTool";

vi.mock("~/features/activity/ActivityEntry", () => ({ default: () => null }));
vi.mock("~/features/navigation/BackLink", () => ({ BackLink: "a" }));
vi.mock("~/lib/clipboard", () => ({ copyPlainText: vi.fn(async () => {}) }));
vi.mock("~/lib/platform", () => ({ isDesktopPlatform: vi.fn(() => true) }));
vi.mock("~/lib/use-desktop-layout", () => ({
  useDesktopLayout: vi.fn(() => true),
}));
vi.mock(
  import("~/components/liquid-glass/preload"),
  async (importOriginal) => ({
    ...(await importOriginal()),
    preloadLiquidMaterial: async () => false,
    warmLiquidMaterial: vi.fn(),
    loadLiquidLens: async () => ({ default: () => <></> }),
    loadLiquidControl: async () => ({ default: () => <></> }),
    loadLiquidSurface: async () => ({ default: () => <></> }),
  }),
);

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  );
  i18n.load("zh-CN", {});
  i18n.activate("zh-CN");
  vi.mocked(isDesktopPlatform).mockReturnValue(true);
  vi.mocked(useDesktopLayout).mockReturnValue(true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  useSettingsStore.setState({ material: "standard" });
  vi.clearAllMocks();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function render(material: "standard" | "frosted" | "liquid") {
  await act(async () => {
    useSettingsStore.setState({ material });
    root.render(
      <I18nProvider i18n={i18n}>
        <MotionProvider>
          <CryptoTool />
        </MotionProvider>
      </I18nProvider>,
    );
  });
}

function input() {
  return container.querySelector<HTMLTextAreaElement>("#crypto-input")!;
}

async function type(value: string) {
  await act(async () => {
    const field = input();
    Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      "value",
    )!.set!.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function button(label: string) {
  return Array.from(container.querySelectorAll("button")).find(
    (node) =>
      node.getAttribute("aria-label") === label || node.textContent === label,
  )!;
}

async function select(label: string) {
  await act(async () => {
    button(label).dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
    );
  });
}

describe("加解密工作台", () => {
  it("液态首行只保留算法和语义标题，静态降级及切换材质保留输入节点和选区", async () => {
    await render("standard");
    const original = input();
    await type("春江花月夜");
    original.focus();
    original.setSelectionRange(1, 4);
    await render("liquid");
    expect(container.querySelectorAll("h1")).toHaveLength(1);
    expect(container.querySelector("h1")?.classList.contains("sr-only")).toBe(
      true,
    );
    expect(container.querySelector("header")).toBeNull();
    expect(
      container.querySelectorAll("[data-window-toolbar] [role=tab]"),
    ).toHaveLength(5);
    expect(
      container.querySelector('[data-material-first-paint="fallback"]'),
    ).not.toBeNull();
    expect(input().closest("[inert], [data-material-paint-region]")).toBeNull();
    await render("frosted");
    expect(container.querySelector("header h1")).not.toBeNull();
    expect(
      container.querySelector("[data-crypto-liquid],[data-window-toolbar]"),
    ).toBeNull();
    expect(input()).toBe(original);
    expect(document.activeElement).toBe(original);
    expect([original.selectionStart, original.selectionEnd]).toEqual([1, 4]);
    expect(original.value).toBe("春江花月夜");
  });

  it("窄桌面合并算法导航，移动平台保留原有标题和单独的算法条", async () => {
    vi.mocked(useDesktopLayout).mockReturnValue(false);
    await render("liquid");
    expect(container.querySelectorAll("header [role=tablist]")).toHaveLength(1);
    expect(container.querySelectorAll("[role=tablist]")).toHaveLength(1);
    expect(container.querySelector("header a")).not.toBeNull();
    vi.mocked(isDesktopPlatform).mockReturnValue(false);
    await render("liquid");
    expect(
      container.querySelector(
        "[data-crypto-liquid],[data-material-first-paint]",
      ),
    ).toBeNull();
    expect(container.querySelector("header h1")?.textContent).toBe("加解密");
    expect(
      container.querySelector("header + div [role=tablist]"),
    ).not.toBeNull();
  });

  it("液态方向和选项按钮共用中性玻璃，切换状态不更换材质", async () => {
    await render("liquid");
    const option = button("URL 安全");
    expect(option.getAttribute("aria-pressed")).toBe("false");
    await act(async () => option.click());
    expect(option.getAttribute("aria-pressed")).toBe("true");
    for (const control of [button("切换编码与解码"), option]) {
      expect(control.getAttribute("data-variant")).toBe("outline");
      expect(control.getAttribute("data-size")).toBe("sm");
      expect(control.closest("[data-material-panel]")).toBeNull();
      expect(
        control.querySelector(
          '[data-material-variant="button"][data-material-tone="neutral"]',
        ),
      ).not.toBeNull();
    }
  });

  it("液态统计位于编辑框底部，输入和清空时互换按钮的空间保持稳定", async () => {
    await render("liquid");
    const stats = "[data-crypto-editor] > [data-crypto-stats]";
    const reserved = "[data-crypto-reserve-swap]";
    expect(container.querySelectorAll(stats)).toHaveLength(0);
    expect(container.querySelector(reserved)).not.toBeNull();
    await type("hi");
    expect(container.querySelector(reserved)).toBeNull();
    expect(
      Array.from(container.querySelectorAll(stats), (node) => node.textContent),
    ).toEqual(["2 字符 / 2 B", "4 字符 / 4 B"]);
    expect(
      container.querySelector(
        "[data-material-paint-region] [data-crypto-stats]",
      ),
    ).toBeNull();
    await act(async () => button("清空").click());
    expect(container.querySelectorAll(stats)).toHaveLength(0);
    expect(container.querySelector(reserved)).not.toBeNull();
    await render("standard");
    await type("hi");
    expect(container.querySelectorAll(stats)).toHaveLength(0);
    expect(
      container.querySelectorAll(
        "[data-material-paint-region] [data-crypto-stats]",
      ),
    ).toHaveLength(2);
  });

  it("Hex 选项独立生效，互换仅执行一次，错误与清空后禁止复制", async () => {
    await render("liquid");
    await select("Hex");
    await type("你好");
    await act(async () => button("大写").click());
    await act(async () => button("空格分隔").click());
    expect(
      container.querySelectorAll('[data-material-button][aria-pressed="true"]'),
    ).toHaveLength(2);
    await act(async () => button("互换").click());
    expect(input().value).toBe("E4 BD A0 E5 A5 BD");
    expect(
      container.querySelector<HTMLTextAreaElement>("#crypto-output")?.value,
    ).toBe("你好");
    await type("abc");
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
    expect(button("复制").disabled).toBe(true);
    expect(button("互换")).toBeUndefined();
    await act(async () => button("清空").click());
    expect(input().value).toBe("");
    expect(button("复制").disabled).toBe(true);
  });

  it("SHA 切换大小写复用摘要，连续输入保留复制按钮并禁止复制过期值", async () => {
    const first = {
      "SHA-1": "ab",
      "SHA-256": "bc",
      "SHA-384": "cd",
      "SHA-512": "de",
    };
    let finish!: (value: typeof first) => void;
    const slow = new Promise<typeof first>((resolve) => {
      finish = resolve;
    });
    const digest = vi
      .spyOn(algorithms, "digestShaAll")
      .mockResolvedValueOnce(first)
      .mockReturnValueOnce(slow)
      .mockResolvedValueOnce({ ...first, "SHA-256": "ef" });
    await render("liquid");
    await select("SHA");
    await type("a");
    const primary = button("复制 SHA-256");
    const row = button("复制 SHA-512");
    const face = primary.querySelector("[data-material-face]");
    expect(face).not.toBeNull();
    await act(async () => button("大写").click());
    expect(digest).toHaveBeenCalledTimes(1);
    expect(
      container.querySelector("[data-slot=hairline-list] p")?.textContent,
    ).toBe("BC");
    await type("ab");
    expect(primary.disabled && row.disabled).toBe(true);
    expect(primary.querySelector("[data-material-face]")).toBe(face);
    expect(button("复制 SHA-512")).toBe(row);
    primary.click();
    row.click();
    expect(copyPlainText).not.toHaveBeenCalled();
    await type("abc");
    await act(async () => finish(first));
    expect(primary.disabled || row.disabled).toBe(false);
    expect(button("复制 SHA-256")).toBe(primary);
    expect(button("复制 SHA-512")).toBe(row);
    await act(async () => primary.click());
    expect(copyPlainText).toHaveBeenCalledExactlyOnceWith("EF");
  });

  it.each(["standard", "frosted", "liquid"] as const)(
    "在 %s 材质中单一结果只写复制，摘要和 JWT 标明复制对象",
    async (material) => {
      await render(material);
      for (const algorithm of ["Base64", "URL", "Hex"]) {
        await select(algorithm);
        expect(button("复制").getAttribute("aria-label")).toBe("复制");
      }
      await select("SHA");
      expect(button("复制 SHA-256").disabled).toBe(true);
      await select("JWT");
      const payload = { sub: "example" };
      await type(
        [
          btoa(JSON.stringify({ typ: "JWT" })),
          btoa(JSON.stringify(payload)),
          "demo",
        ].join("."),
      );
      expect(button("复制 Header")).toBeDefined();
      expect(button("复制 Signature")).toBeDefined();
      await act(async () => button("复制 Payload").click());
      expect(copyPlainText).toHaveBeenCalledExactlyOnceWith(
        JSON.stringify(payload, null, 2),
      );
    },
  );
});
