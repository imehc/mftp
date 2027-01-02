// @vitest-environment happy-dom

import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { CopyButton } from "./CopyButton";
import { StaticMaterialProvider } from "./liquid-glass/MaterialEffects";

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  i18n.load("zh-CN", {});
  i18n.activate("zh-CN");
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

it.each([true, false])(
  "保留标签为 %s 时复制一次并提供成功反馈",
  async (preserveLabel) => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    await act(async () =>
      root.render(
        <StaticMaterialProvider>
          <I18nProvider i18n={i18n}>
            <CopyButton
              value="隔离摘要"
              label="复制摘要"
              showLabel
              preserveLabel={preserveLabel}
              writeText={writeText}
            />
          </I18nProvider>
        </StaticMaterialProvider>,
      ),
    );
    const button = container.querySelector("button")!;
    await act(async () => button.click());
    expect(writeText).toHaveBeenCalledExactlyOnceWith("隔离摘要");
    expect(button.getAttribute("aria-label")).toBe("已复制");
    expect(button.textContent).toBe(preserveLabel ? "复制摘要" : "已复制");
  },
);
