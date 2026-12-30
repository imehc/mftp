// @vitest-environment happy-dom

import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { StaticMaterialProvider } from "~/components/liquid-glass/MaterialEffects";
import { useSettingsStore } from "~/store/settings";

import { LogDetailShell } from "./LogDetailShell";

let root: Root;
let container: HTMLDivElement;
const back = vi.fn();
const copy = vi.fn();

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  i18n.load("zh-CN", {});
  i18n.activate("zh-CN");
  back.mockClear();
  copy.mockClear();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  useSettingsStore.setState({ material: "standard" });
  vi.unstubAllGlobals();
});

async function render(material: "standard" | "frosted" | "liquid") {
  useSettingsStore.setState({ material });
  await act(async () =>
    root.render(
      <StaticMaterialProvider>
        <I18nProvider i18n={i18n}>
          <LogDetailShell
            focusKey="isolated"
            title="连接主机"
            contextMeta={<time>12/30 12:00</time>}
            contextAction={<button onClick={copy}>复制日志</button>}
            summary={<p>隔离摘要</p>}
            metadataOpen={false}
            onMetadataOpenChange={() => {}}
            onBack={back}
          >
            <p>隔离正文</p>
          </LogDetailShell>
        </I18nProvider>
      </StaticMaterialProvider>,
    ),
  );
}

it.each(["standard", "frosted"] as const)(
  "%s 保留上下文复制与独立摘要",
  async (material) => {
    await render(material);
    expect(
      container.querySelector("[data-log-context]")?.textContent,
    ).toContain("复制日志");
    expect(container.querySelector("header")?.textContent).not.toContain(
      "复制日志",
    );
    expect(
      container.querySelector("[data-activity-content-panel]")?.textContent,
    ).toContain("隔离摘要");
  },
);

it("液态详情将复制放入标题，元信息与摘要合并，并保留单次操作和返回", async () => {
  await render("liquid");
  expect(container.querySelector("[data-log-context]")).toBeNull();
  expect(
    container.querySelector(".activity-log-overview")?.textContent,
  ).toContain("12/30 12:00历史摘要隔离摘要");
  const buttons =
    container.querySelectorAll<HTMLButtonElement>("header button");
  expect(buttons[0].getAttribute("data-material-button")).toBe("");
  expect(buttons[1].textContent).toBe("复制日志");
  await act(async () => buttons[1].click());
  expect(copy).toHaveBeenCalledOnce();
  await act(async () =>
    buttons[1].dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    ),
  );
  expect(back).toHaveBeenCalledOnce();
  await act(async () => buttons[0].click());
  expect(back).toHaveBeenCalledTimes(2);
  const scroll = container.querySelector<HTMLElement>(
    "[data-activity-scroller]",
  )!;
  await act(async () =>
    scroll.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    ),
  );
  expect(back).toHaveBeenCalledTimes(3);
});
