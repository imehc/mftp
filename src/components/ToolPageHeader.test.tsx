// @vitest-environment happy-dom

import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import AppPageLayout from "./AppPageLayout";
import { ToolPageHeader } from "./ToolPageHeader";

vi.mock("~/features/activity/ActivityEntry", () => ({
  default: () => null,
}));
vi.mock("~/lib/use-desktop-layout", () => ({
  useDesktopLayout: () => true,
}));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  i18n.loadAndActivate({ locale: "zh-CN", messages: {} });
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

it("页面布局只在显式接入时给标题操作栏转交液态密度标记", async () => {
  for (const enabled of [undefined, true, false]) {
    await act(async () =>
      root.render(
        <I18nProvider i18n={i18n}>
          <AppPageLayout
            title="测试页面"
            showHome={false}
            showActivity={false}
            liquidToolbar={enabled}
            actions={<button type="button">操作</button>}
          >
            <section data-test-body="">正文</section>
          </AppPageLayout>
        </I18nProvider>,
      ),
    );
    expect(
      container.querySelector("header")?.hasAttribute("data-liquid-toolbar"),
    ).toBe(enabled === true);
    expect(
      container
        .querySelector("[data-test-body]")
        ?.closest("[data-liquid-toolbar]"),
    ).toBeNull();
    expect(container.querySelectorAll("h1")).toHaveLength(1);
  }
});

it("桌面读屏标题不因工具栏密度选项创建空操作栏", async () => {
  await act(async () =>
    root.render(
      <I18nProvider i18n={i18n}>
        <ToolPageHeader
          title="测试工作区"
          desktopMode="title-only"
          liquidToolbar
        />
      </I18nProvider>,
    ),
  );
  expect(container.querySelector("h1")?.textContent).toBe("测试工作区");
  expect(container.querySelector("header,[data-liquid-toolbar]")).toBeNull();
});
