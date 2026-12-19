// @vitest-environment happy-dom

import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const layoutState = vi.hoisted(() => ({ desktop: false }));

vi.mock("~/lib/use-desktop-layout", () => ({
  useDesktopLayout: () => layoutState.desktop,
}));

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "./sheet";

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  i18n.loadAndActivate({ locale: "zh-CN", messages: {} });
  layoutState.desktop = false;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Sheet 响应式方向与标题栏对齐", () => {
  it("移动端默认将右侧抽屉转为底部抽屉，带抓手且不叠加顶部安全区", async () => {
    await act(async () => {
      root.render(
        <I18nProvider i18n={i18n}>
          <Sheet open>
            <SheetContent side="right" showCloseButton={false}>
              <SheetHeader
                showCloseButton
                actions={<button type="button">刷新</button>}
              >
                <SheetTitle>离线翻译模型</SheetTitle>
                <SheetDescription className="sr-only">说明</SheetDescription>
              </SheetHeader>
            </SheetContent>
          </Sheet>
        </I18nProvider>,
      );
    });

    const content = document.body.querySelector<HTMLElement>(
      '[data-slot="sheet-content"]',
    );
    expect(content).not.toBeNull();
    expect(content?.dataset.side).toBe("bottom");
    expect(content?.className).toContain("pb-(--safe-bottom,0px)");
    expect(content?.className).not.toContain("pt-(--safe-top,0px)");
    expect(
      content?.querySelector('[data-slot="sheet-grabber"]'),
    ).not.toBeNull();

    const header = content?.querySelector<HTMLElement>(
      '[data-slot="sheet-header"]',
    );
    expect(header?.querySelector('[data-slot="sheet-close"]')).not.toBeNull();
  });

  it("桌面端保持原始右侧滑出且不显示底部抽屉抓手", async () => {
    layoutState.desktop = true;

    await act(async () => {
      root.render(
        <I18nProvider i18n={i18n}>
          <Sheet open>
            <SheetContent side="right" showCloseButton={false}>
              <SheetHeader showCloseButton>
                <SheetTitle>离线翻译模型</SheetTitle>
              </SheetHeader>
            </SheetContent>
          </Sheet>
        </I18nProvider>,
      );
    });

    const content = document.body.querySelector<HTMLElement>(
      '[data-slot="sheet-content"]',
    );
    expect(content?.dataset.side).toBe("right");
    expect(content?.className).toContain("pt-(--safe-top,0px)");
    expect(content?.querySelector('[data-slot="sheet-grabber"]')).toBeNull();
  });

  it("移动端显式左侧抽屉保持左侧方向并保留顶部安全区", async () => {
    await act(async () => {
      root.render(
        <I18nProvider i18n={i18n}>
          <Sheet open>
            <SheetContent side="left" showCloseButton={false}>
              <SheetTitle>主机列表</SheetTitle>
            </SheetContent>
          </Sheet>
        </I18nProvider>,
      );
    });

    const content = document.body.querySelector<HTMLElement>(
      '[data-slot="sheet-content"]',
    );
    expect(content?.dataset.side).toBe("left");
    expect(content?.className).toContain("pt-(--safe-top,0px)");
    expect(content?.querySelector('[data-slot="sheet-grabber"]')).toBeNull();
  });
});
