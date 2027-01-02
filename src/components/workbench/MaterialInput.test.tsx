// @vitest-environment happy-dom

import { act, createRef } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

import { MaterialPaintFallbackContext } from "~/components/liquid-glass/paint-fallback";
import McpTextInput from "~/features/mcp/McpTextInput";
import { isDesktopPlatform } from "~/lib/platform";
import { useSettingsStore } from "~/store/settings";

import { LiquidPageScope } from "./LiquidPageScope";
import { MaterialInput } from "./MaterialInput";

vi.mock("~/lib/platform", () => ({ isDesktopPlatform: vi.fn(() => true) }));
vi.mock("~/components/liquid-glass/surface/MaterialLayer", () => ({
  MaterialLayer: () => null,
}));

it("材质往返保留原生输入节点、草稿、选区和关联语义", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const previous = useSettingsStore.getState().material;
  useSettingsStore.setState({ material: "standard" });
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const ref = createRef<HTMLInputElement>();
  try {
    await act(async () =>
      root.render(
        <form>
          <label htmlFor="material-draft">名称</label>
          <MaterialInput
            ref={ref}
            id="material-draft"
            name="name"
            defaultValue="尚未保存"
            aria-invalid
            aria-describedby="material-draft-error"
          />
          <span id="material-draft-error">请输入名称</span>
        </form>,
      ),
    );
    const input = ref.current!;
    input.focus();
    input.value = "编辑到一半";
    input.setSelectionRange(1, 4);
    for (const material of ["liquid", "frosted", "standard"] as const) {
      await act(async () => useSettingsStore.setState({ material }));
      expect(ref.current).toBe(input);
      expect(document.activeElement).toBe(input);
      expect(input.value).toBe("编辑到一半");
      expect([input.selectionStart, input.selectionEnd]).toEqual([1, 4]);
      expect(input.labels?.[0].textContent).toBe("名称");
      expect(input.getAttribute("aria-describedby")).toBe(
        "material-draft-error",
      );
      expect(input.getAttribute("aria-invalid")).toBe("true");
      expect(new FormData(host.querySelector("form")!).get("name")).toBe(
        "编辑到一半",
      );
    }
  } finally {
    await act(async () => root.unmount());
    host.remove();
    useSettingsStore.setState({ material: previous });
    vi.unstubAllGlobals();
  }
});

it("仅桌面字段在移动端保持原输入且桌面材质切换保留草稿和焦点", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const previous = useSettingsStore.getState().material;
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  try {
    for (const desktop of [true, false]) {
      vi.mocked(isDesktopPlatform).mockReturnValue(desktop);
      await act(async () => {
        root.render(
          <LiquidPageScope>
            <MaterialInput desktopOnly defaultValue="文件夹草稿" />
          </LiquidPageScope>,
        );
      });
      const input = host.querySelector("input")!;
      input.focus();
      input.setSelectionRange(1, 4);
      for (const material of ["standard", "liquid", "frosted"] as const) {
        await act(async () => useSettingsStore.setState({ material }));
        expect(host.querySelector("input")).toBe(input);
        expect(document.activeElement).toBe(input);
        expect(input.value).toBe("文件夹草稿");
        expect([input.selectionStart, input.selectionEnd]).toEqual([1, 4]);
        expect(input.dataset.slot).toBe(
          desktop && material === "liquid" ? "input-group-control" : "input",
        );
        expect(
          host.querySelector('[data-ui-control="input-group"]') !== null,
        ).toBe(desktop);
      }
    }
    vi.mocked(isDesktopPlatform).mockReturnValue(true);
    await act(async () => {
      useSettingsStore.setState({ material: "liquid" });
      root.render(<MaterialInput desktopOnly />);
    });
    expect(host.querySelector('[data-ui-control="input-group"]')).toBeNull();
    expect(host.querySelector("input")?.dataset.slot).toBe("input");
  } finally {
    await act(async () => root.unmount());
    host.remove();
    useSettingsStore.setState({ material: previous });
    vi.mocked(isDesktopPlatform).mockReturnValue(true);
    vi.unstubAllGlobals();
  }
});

it("MCP 已接入字段在材质与静态降级往返时保留草稿、选区和焦点", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.mocked(isDesktopPlatform).mockReturnValue(true);
  const previous = useSettingsStore.getState().material;
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const render = (fallback: boolean) =>
    root.render(
      <LiquidPageScope>
        <MaterialPaintFallbackContext value={fallback}>
          <McpTextInput defaultValue="隔离 MCP 名称" />
        </MaterialPaintFallbackContext>
      </LiquidPageScope>,
    );
  try {
    useSettingsStore.setState({ material: "standard" });
    await act(async () => render(false));
    const input = host.querySelector("input")!;
    input.focus();
    input.value = "编辑中的 MCP 草稿";
    input.setSelectionRange(1, 5);
    for (const material of [
      "liquid",
      "frosted",
      "liquid",
      "standard",
    ] as const) {
      for (const fallback of [false, true]) {
        await act(async () => {
          useSettingsStore.setState({ material });
          render(fallback);
        });
        expect(host.querySelector("input")).toBe(input);
        expect(document.activeElement).toBe(input);
        expect(input.value).toBe("编辑中的 MCP 草稿");
        expect([input.selectionStart, input.selectionEnd]).toEqual([1, 5]);
      }
    }
  } finally {
    await act(async () => root.unmount());
    host.remove();
    useSettingsStore.setState({ material: previous });
    vi.unstubAllGlobals();
  }
});
