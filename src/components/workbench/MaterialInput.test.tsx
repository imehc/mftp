// @vitest-environment happy-dom

import { act, createRef } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

import { useSettingsStore } from "~/store/settings";

import { MaterialInput } from "./MaterialInput";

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
