// @vitest-environment happy-dom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

import { useLiquidMaterialEffects } from "~/components/liquid-glass/MaterialEffects";
import { useSettingsStore } from "~/store/settings";

import { SshSftpMaterial } from "./SshSftpMaterial";

vi.mock("~/components/liquid-glass/preload", () => ({
  preloadLiquidMaterial: () => new Promise(() => {}),
  warmLiquidMaterial: vi.fn(),
}));

function Workspace() {
  const liquid = useLiquidMaterialEffects();
  return (
    <main data-ssh-page="">
      <nav data-material-paint-region="">
        <button>
          {liquid ? <span hidden data-material-paint="popup" /> : null}文件
        </button>
      </nav>
      <textarea defaultValue="保留的终端输出" />
    </main>
  );
}

it("准备、断点与超时降级只限制导航，终端节点、草稿和输入焦点持续保留", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const render = async (compact: boolean) =>
    act(async () =>
      root.render(
        <SshSftpMaterial compact={compact}>
          <Workspace />
        </SshSftpMaterial>,
      ),
    );
  const setMaterial = useSettingsStore.getState().setMaterial;
  try {
    setMaterial("standard");
    await render(false);
    const terminal = container.querySelector("textarea")!;
    terminal.value += "\n正在输入";
    terminal.focus();
    await act(async () => setMaterial("liquid"));
    expect(container.querySelector("nav")?.inert).toBe(true);
    expect(terminal.closest("[inert],[data-material-paint-region]")).toBeNull();
    expect(document.activeElement).toBe(terminal);
    await render(true);
    expect(container.querySelector("textarea")).toBe(terminal);
    expect(document.activeElement).toBe(terminal);
    expect(terminal.value).toContain("正在输入");
    await act(async () => vi.advanceTimersByTimeAsync(4100));
    expect(
      container.firstElementChild?.getAttribute("data-material-first-paint"),
    ).toBe("fallback");
    expect(container.querySelector("nav")?.inert).toBe(false);
    expect(container.querySelector("[data-material-paint]")).toBeNull();
    expect(document.activeElement).toBe(terminal);
    await act(async () => setMaterial("standard"));
    expect(container.querySelector("textarea")).toBe(terminal);
    expect(
      container.querySelector("[inert],[data-material-first-paint]"),
    ).toBeNull();
  } finally {
    await act(async () => root.unmount());
    container.remove();
    setMaterial("standard");
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});
