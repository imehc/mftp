// @vitest-environment happy-dom

import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { computeBreadcrumbHiddenCount } from "./SftpPathBreadcrumb";
import SftpToolbar from "./SftpToolbar";

i18n.load("zh-CN", {});
i18n.activate("zh-CN");

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

async function renderToolbar(
  cwd = "/root",
  onNavigate?: (path: string) => void,
) {
  await act(async () => {
    root.render(
      <I18nProvider i18n={i18n}>
        <SftpToolbar
          cwd={cwd}
          loading={false}
          busy={false}
          onNavigate={onNavigate}
          onHome={vi.fn()}
          onParent={vi.fn()}
          onRefresh={vi.fn()}
          onCreate={vi.fn()}
          onUpload={vi.fn()}
          onUploadDir={vi.fn()}
          sort={{ key: "name", direction: "asc" }}
          onSort={vi.fn()}
        />
      </I18nProvider>,
    );
  });
}

function toolbarButton(label: string) {
  return container.querySelector<HTMLButtonElement>(
    `button[aria-label="${label}"]`,
  );
}

describe("文件目录行操作", () => {
  it("新建与上传以纯图标放在目录行右侧", async () => {
    await renderToolbar();

    expect(toolbarButton("新建")?.textContent).toBe("");
    expect(toolbarButton("上传")?.textContent).toBe("");
    const buttons = Array.from(container.querySelectorAll("button")).map(
      (button) => button.getAttribute("aria-label"),
    );
    expect(buttons.indexOf("刷新")).toBeLessThan(buttons.indexOf("新建"));
    expect(buttons.indexOf("新建")).toBeLessThan(buttons.indexOf("上传"));
  });

  it("上传菜单不再重复提供新建入口", async () => {
    await renderToolbar();
    const upload = toolbarButton("上传");
    if (!upload) throw new Error("找不到上传按钮");

    await act(async () => {
      upload.dispatchEvent(
        new PointerEvent("pointerdown", {
          bubbles: true,
          button: 0,
          pointerType: "mouse",
        }),
      );
      upload.click();
      for (let index = 0; index < 8; index++) await Promise.resolve();
    });

    const labels = Array.from(
      document.querySelectorAll("[role='menuitem']"),
    ).map((item) => item.textContent?.trim());
    expect(labels).toEqual(["上传文件", "上传文件夹"]);
  });

  it("空间充足时即使多级深路径也不显示省略号，空间不足时仅折叠放不下的前段", async () => {
    // 空间充足（7 段总宽 12 + 7*40 + 6*6 = 328 <= 420）：不折叠
    expect(
      computeBreadcrumbHiddenCount({
        containerWidth: 420,
        rootWidth: 12,
        ellipsisWidth: 24,
        separatorWidth: 6,
        segmentWidths: [40, 40, 40, 40, 40, 40, 40],
      }),
    ).toBe(0);

    // 空间仅够放 3 段（12 + 24 + 40 + 2*(6+40) = 168 <= 180）：折叠前 4 段
    expect(
      computeBreadcrumbHiddenCount({
        containerWidth: 180,
        rootWidth: 12,
        ellipsisWidth: 24,
        separatorWidth: 6,
        segmentWidths: [40, 40, 40, 40, 40, 40, 40],
      }),
    ).toBe(4);

    // 在渲染层模拟容器窄宽，验证省略号菜单列出所有被折叠的深层路径并可精准跳转
    const onNavigate = vi.fn();
    let resizeCallback: (() => void) | null = null;
    const OriginalResizeObserver = globalThis.ResizeObserver;
    globalThis.ResizeObserver = class {
      constructor(cb: ResizeObserverCallback) {
        resizeCallback = () => cb([], this as unknown as ResizeObserver);
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;

    try {
      await renderToolbar(
        "/Users/demo/workspace/app/src/features/sftp",
        onNavigate,
      );
      const nav = container.querySelector<HTMLElement>(
        'nav[aria-label="当前路径"]',
      );
      if (!nav) throw new Error("找不到路径面包屑");

      Object.defineProperty(nav, "clientWidth", {
        configurable: true,
        value: 180,
      });
      const rootEl = nav.querySelector<HTMLElement>("[data-measure-root]");
      const ellipsisEl = nav.querySelector<HTMLElement>(
        "[data-measure-ellipsis]",
      );
      const sepEl = nav.querySelector<HTMLElement>("[data-measure-sep]");
      const segEls = Array.from(
        nav.querySelectorAll<HTMLElement>("[data-measure-seg]"),
      );
      if (rootEl)
        rootEl.getBoundingClientRect = () => ({ width: 12 }) as DOMRect;
      if (ellipsisEl)
        ellipsisEl.getBoundingClientRect = () => ({ width: 24 }) as DOMRect;
      if (sepEl) sepEl.getBoundingClientRect = () => ({ width: 6 }) as DOMRect;
      for (const seg of segEls) {
        seg.getBoundingClientRect = () => ({ width: 40 }) as DOMRect;
      }

      await act(async () => {
        resizeCallback?.();
        for (let index = 0; index < 4; index++) await Promise.resolve();
      });

      const ellipsis = toolbarButton("展开上级目录");
      expect(ellipsis).not.toBeNull();
      await act(async () => {
        ellipsis?.dispatchEvent(
          new PointerEvent("pointerdown", {
            bubbles: true,
            button: 0,
            pointerType: "mouse",
          }),
        );
        ellipsis?.click();
        for (let index = 0; index < 8; index++) await Promise.resolve();
      });

      const items = Array.from(document.querySelectorAll("[role='menuitem']"));
      expect(items).toHaveLength(4);
      expect(items[2].textContent).toContain("/Users/demo/workspace");

      await act(async () => {
        (items[2] as HTMLElement).click();
        for (let index = 0; index < 8; index++) await Promise.resolve();
      });
      expect(onNavigate).toHaveBeenCalledWith("/Users/demo/workspace");
    } finally {
      globalThis.ResizeObserver = OriginalResizeObserver;
    }
  });
});
