// @vitest-environment happy-dom

import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { act, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TooltipProvider } from "~/components/ui/tooltip";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import {
  DEFAULT_POETRY_FONT_SIZE,
  DEFAULT_POETRY_LINE_HEIGHT,
  POETRY_FONT_SIZE_MAX,
  POETRY_FONT_SIZE_MIN,
} from "../store/poetry-store";
import ReadingSettingsPopover from "./ReadingSettingsPopover";

vi.mock("~/lib/use-desktop-layout", () => ({
  useDesktopLayout: vi.fn(() => true),
}));

i18n.load("zh-CN", {});
i18n.activate("zh-CN");

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.mocked(useDesktopLayout).mockReturnValue(true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

async function renderPopover(
  props: Partial<ComponentProps<typeof ReadingSettingsPopover>> = {},
) {
  const onFontSizeChange = props.onFontSizeChange ?? vi.fn();
  const onLineHeightChange = props.onLineHeightChange ?? vi.fn();
  await act(async () => {
    root.render(
      <I18nProvider i18n={i18n}>
        <TooltipProvider>
          <ReadingSettingsPopover
            fontSize={DEFAULT_POETRY_FONT_SIZE}
            lineHeight={DEFAULT_POETRY_LINE_HEIGHT}
            onFontSizeChange={onFontSizeChange}
            onLineHeightChange={onLineHeightChange}
            {...props}
          />
        </TooltipProvider>
      </I18nProvider>,
    );
  });
  return { onFontSizeChange, onLineHeightChange };
}

async function openPopover() {
  const trigger = container.querySelector<HTMLButtonElement>(
    'button[aria-label="阅读设置"]',
  );
  expect(trigger).not.toBeNull();
  await act(async () => trigger?.click());
}

function findButton(label: string) {
  return [...document.body.querySelectorAll<HTMLButtonElement>("button")].find(
    (btn) =>
      btn.getAttribute("aria-label") === label ||
      btn.textContent?.trim() === label,
  );
}

describe("古诗词阅读设置浮层", () => {
  it("支持字号步进器边界控制与行距预设切换", async () => {
    const onFontSizeChange = vi.fn();
    const onLineHeightChange = vi.fn();
    await renderPopover({
      fontSize: POETRY_FONT_SIZE_MIN,
      lineHeight: 1.9,
      onFontSizeChange,
      onLineHeightChange,
    });
    await openPopover();

    const decrease = findButton("缩小");
    const increase = findButton("放大");
    expect(decrease?.disabled).toBe(true);
    expect(increase?.disabled).toBe(false);
    await act(async () => increase?.click());
    expect(onFontSizeChange).toHaveBeenCalledWith(POETRY_FONT_SIZE_MIN + 1);

    const relaxed = findButton("宽松");
    await act(async () => relaxed?.click());
    expect(onLineHeightChange).toHaveBeenCalledWith(2.3);
  });

  it("默认值时不显示重置，修改后点击一键恢复默认排版", async () => {
    await renderPopover({
      fontSize: DEFAULT_POETRY_FONT_SIZE,
      lineHeight: DEFAULT_POETRY_LINE_HEIGHT,
    });
    await openPopover();
    expect(findButton("重置")).toBeUndefined();

    const onFontSizeChange = vi.fn();
    const onLineHeightChange = vi.fn();
    await renderPopover({
      fontSize: POETRY_FONT_SIZE_MAX,
      lineHeight: 2.3,
      onFontSizeChange,
      onLineHeightChange,
    });
    const reset = findButton("重置");
    expect(reset).toBeDefined();
    await act(async () => reset?.click());
    expect(onFontSizeChange).toHaveBeenCalledWith(DEFAULT_POETRY_FONT_SIZE);
    expect(onLineHeightChange).toHaveBeenCalledWith(DEFAULT_POETRY_LINE_HEIGHT);
  });

  it("仅在桌面端展示阅读布局切换并与回调同步", async () => {
    const onReadingLayoutChange = vi.fn();
    await renderPopover({
      readingLayout: "split",
      onReadingLayoutChange,
    });
    await openPopover();
    const stacked = findButton("通读");
    expect(stacked).toBeDefined();
    await act(async () => stacked?.click());
    expect(onReadingLayoutChange).toHaveBeenCalledWith("stacked");

    vi.mocked(useDesktopLayout).mockReturnValue(false);
    await renderPopover({
      readingLayout: "split",
      onReadingLayoutChange,
    });
    expect(findButton("通读")).toBeUndefined();
  });
});
