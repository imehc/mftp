// @vitest-environment happy-dom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

import { useSettingsStore } from "~/store/settings";

import { ActionGroup, ActionGroupItem } from "./action-group";

vi.mock("~/components/liquid-glass/surface/LiquidActionGroupSurface", () => ({
  default: () => <canvas data-test-action-glass="" />,
}));

it("液态动作组支持方向键跳过禁用项，点击只触发一次并在标准模式恢复行内按钮", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const edit = vi.fn();
  const remove = vi.fn();
  const setMaterial = useSettingsStore.getState().setMaterial;

  try {
    setMaterial("liquid");
    await act(async () =>
      root.render(
        <ActionGroup aria-label="服务操作">
          <ActionGroupItem onClick={edit}>编辑</ActionGroupItem>
          <ActionGroupItem disabled onClick={remove}>
            删除
          </ActionGroupItem>
          <ActionGroupItem>更多</ActionGroupItem>
        </ActionGroup>,
      ),
    );
    await act(async () => vi.dynamicImportSettled());
    const buttons = container.querySelectorAll("button");
    expect(container.querySelector('[role="toolbar"]')).not.toBeNull();
    expect(container.querySelectorAll("canvas")).toHaveLength(1);
    await act(async () => {
      buttons[0].focus();
      buttons[0].dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "ArrowRight",
          bubbles: true,
          cancelable: true,
        }),
      );
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(document.activeElement).toBe(buttons[2]);
    await act(async () => {
      buttons[0].click();
      buttons[1].click();
    });
    expect(edit).toHaveBeenCalledOnce();
    expect(remove).not.toHaveBeenCalled();
    await act(async () => setMaterial("standard"));
    expect(container.querySelector("canvas,[role=toolbar]")).toBeNull();
    expect(container.querySelectorAll("button")).toHaveLength(3);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    setMaterial("standard");
    vi.unstubAllGlobals();
  }
});
