// @vitest-environment happy-dom
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AppErrorBoundary } from "./AppErrorBoundary";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

describe("全局错误边界", () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    i18n.loadAndActivate({ locale: "zh-CN", messages: {} });
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    host.remove();
    vi.restoreAllMocks();
  });

  it("捕获子组件渲染异常后展示恢复界面，点击重试可重新渲染", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    let shouldThrow = true;

    function FlakyChild() {
      if (shouldThrow) throw new Error("boom");
      return <div>正常恢复</div>;
    }

    await act(async () => {
      root.render(
        <I18nProvider i18n={i18n}>
          <AppErrorBoundary>
            <FlakyChild />
          </AppErrorBoundary>
        </I18nProvider>,
      );
    });

    expect(host.textContent).toContain("页面遇到意外错误");
    shouldThrow = false;
    const retryButton = [...host.querySelectorAll("button")].find((btn) =>
      btn.textContent?.includes("重试"),
    );
    expect(retryButton).not.toBeUndefined();

    await act(async () => {
      retryButton!.click();
    });

    expect(host.textContent).toContain("正常恢复");
  });
});
