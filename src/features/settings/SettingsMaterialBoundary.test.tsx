// @vitest-environment happy-dom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useLiquidMaterialEffects } from "~/components/liquid-glass/MaterialEffects";
import { useSettingsStore } from "~/store/settings";

import { SettingsMaterialBoundary } from "./SettingsMaterialBoundary";

const preload = vi.hoisted(() => vi.fn());

vi.mock("~/components/liquid-glass/preload", () => ({
  preloadLiquidMaterial: preload,
  warmLiquidMaterial: vi.fn(),
}));

let container: HTMLDivElement;
let root: Root;
let frames: Map<number, FrameRequestCallback>;
let nextFrame: number;

function Content({ kind = "popup" }: { kind?: string }) {
  const liquid = useLiquidMaterialEffects();
  return (
    <main data-settings-scroll-shell="">
      <div data-slot="split-workbench">
        <nav>
          <button>分类</button>
        </nav>
        <section>
          <div data-test-control="">
            {liquid ? <span hidden data-material-paint={kind} /> : null}
          </div>
          <input defaultValue="未保存的草稿" />
        </section>
      </div>
    </main>
  );
}

async function render(generation = "general", kind = "popup") {
  await act(async () =>
    root.render(
      <SettingsMaterialBoundary generation={generation}>
        <Content kind={kind} />
      </SettingsMaterialBoundary>,
    ),
  );
}

async function frame() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
    const callbacks = [...frames.values()];
    frames.clear();
    for (const callback of callbacks) callback(0);
  });
}

function status() {
  return container.firstElementChild?.getAttribute("data-material-first-paint");
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  frames = new Map();
  nextFrame = 0;
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    frames.set(++nextFrame, callback);
    return nextFrame;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    function (this: HTMLElement) {
      return new DOMRect(
        10,
        this.hasAttribute("data-offscreen") ? 5000 : 10,
        100,
        30,
      );
    },
  );
  preload.mockReset().mockResolvedValue(true);
  useSettingsStore.getState().setMaterial("liquid");
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  useSettingsStore.getState().setMaterial("standard");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("模块已缓存仍等待真实绘制，首屏外控件不阻塞，显示后不因异步内容再次隐藏", async () => {
  await render();
  const section = container.querySelector("section")!;
  const host = container.querySelector<HTMLElement>("[data-test-control]")!;
  const later = host.cloneNode(true) as HTMLElement;
  later.setAttribute("data-offscreen", "");
  section.append(later);
  await frame();
  expect(status()).toBe("pending");
  expect(section.inert).toBe(true);
  host.setAttribute("data-glass-ready", "");
  await frame();
  expect(status()).toBe("ready");
  expect(section.inert).toBe(false);
  section.append(host.cloneNode(true));
  later.removeAttribute("data-offscreen");
  await frame();
  expect(status()).toBe("ready");
});

it("开关不会把挂载当成绘制，分段器需要轨道和静止透镜初始化都完成", async () => {
  await render("general", "switch");
  const host = container.querySelector("[data-test-control]")!;
  const switchPaint = document.createElement("span");
  switchPaint.setAttribute("data-material-switch", "");
  host.append(switchPaint);
  await frame();
  expect(status()).toBe("pending");
  host.querySelector("[data-material-switch]")!.setAttribute("data-ready", "");
  await frame();
  expect(status()).toBe("ready");
  await render("data", "lens-track");
  const lens = document.createElement("span");
  lens.hidden = true;
  lens.setAttribute("data-material-lens", "");
  lens.setAttribute("data-ready", "");
  host.append(lens);
  await frame();
  expect(status()).toBe("pending");
  host.setAttribute("data-glass-ready", "");
  await frame();
  expect(status()).toBe("ready");
});

it("快速切页隔离旧代次，迟到的加载完成不能展示尚未绘制的新页", async () => {
  let resolveOld!: (available: boolean) => void;
  let resolveNew!: (available: boolean) => void;
  preload.mockImplementationOnce(
    () =>
      new Promise<boolean>((resolve) => {
        resolveOld = resolve;
      }),
  );
  preload.mockImplementationOnce(
    () =>
      new Promise<boolean>((resolve) => {
        resolveNew = resolve;
      }),
  );
  await render("general");
  await render("ai");
  await act(async () => resolveOld(true));
  await frame();
  expect(status()).toBe("pending");
  container
    .querySelector("[data-test-control]")!
    .setAttribute("data-glass-ready", "");
  await frame();
  expect(status()).toBe("pending");
  await act(async () => resolveNew(true));
  await frame();
  expect(status()).toBe("ready");
});

it("已展示材质丢失就绪信号时稳定降级，恢复信号不会再次替换材质", async () => {
  await render();
  const host = container.querySelector("[data-test-control]")!;
  host.setAttribute("data-glass-ready", "");
  await frame();
  expect(status()).toBe("ready");
  host.removeAttribute("data-glass-ready");
  await frame();
  expect(status()).toBe("fallback");
  expect(container.querySelector("[data-material-paint]")).toBeNull();
  host.setAttribute("data-glass-ready", "");
  await frame();
  expect(status()).toBe("fallback");
});

it("迟到控件单独准备并保持布局，绘制后解除隐藏而不重藏正文", async () => {
  await render();
  const host = container.querySelector("[data-test-control]")!;
  host.setAttribute("data-glass-ready", "");
  await frame();
  const later = document.createElement("button");
  later.innerHTML = '<span hidden data-material-paint="popup"></span>';
  container.querySelector("section")!.append(later);
  await frame();
  expect(status()).toBe("ready");
  expect(later.hasAttribute("data-material-paint-pending")).toBe(true);
  expect(later.inert).toBe(true);
  expect(container.querySelector("section")!.inert).toBe(false);
  later.setAttribute("data-glass-ready", "");
  await frame();
  expect(later.hasAttribute("data-material-paint-pending")).toBe(false);
  expect(later.inert).toBe(false);
  expect(status()).toBe("ready");
});

it("迟到控件绘制失败时释放隐藏并保持静态降级", async () => {
  await render();
  container
    .querySelector("[data-test-control]")!
    .setAttribute("data-glass-ready", "");
  await frame();
  const later = document.createElement("button");
  later.innerHTML = '<span hidden data-material-paint="popup"></span>';
  container.querySelector("section")!.append(later);
  await frame();
  await act(async () => vi.advanceTimersByTimeAsync(4000));
  expect(status()).toBe("fallback");
  expect(later.hasAttribute("data-material-paint-pending")).toBe(false);
  expect(later.inert).toBe(false);
});

it("可见控件内被隐藏的重复预览不阻塞交接或触发超时降级", async () => {
  await render();
  const host = container.querySelector<HTMLElement>("[data-test-control]")!;
  const preview = document.createElement("span");
  preview.setAttribute("data-material-backdrop", "");
  preview.style.display = "none";
  preview.innerHTML = '<span data-material-paint="layer"></span>';
  host.append(preview);
  host.setAttribute("data-glass-ready", "");
  await frame();
  expect(status()).toBe("ready");
  expect(host.hasAttribute("data-material-paint-pending")).toBe(false);
  expect(host.inert).toBe(false);
  await act(async () => vi.advanceTimersByTimeAsync(4000));
  expect(status()).toBe("ready");
  preview.style.display = "block";
  await frame();
  expect(host.hasAttribute("data-material-paint-pending")).toBe(true);
  preview.firstElementChild!.setAttribute("data-glass-ready", "");
  await frame();
  expect(host.hasAttribute("data-material-paint-pending")).toBe(false);
});

it.each(["加载失败", "绘制超时"])(
  "%s 后先卸载玻璃再稳定展示，不替换业务输入或接受迟到的材质",
  async (failure) => {
    if (failure === "加载失败")
      preload.mockRejectedValue(new Error("module unavailable"));
    await render();
    const input = container.querySelector("input")!;
    input.value = "编辑到一半";
    if (failure === "绘制超时") {
      await act(async () => vi.advanceTimersByTimeAsync(4000));
    }
    expect(status()).toBe("fallback");
    expect(container.querySelector("[data-material-paint]")).toBeNull();
    expect(container.querySelector("input")).toBe(input);
    expect(input.value).toBe("编辑到一半");
    await frame();
    expect(status()).toBe("fallback");
  },
);

it("标准与磨砂不预热，材质切换不重挂输入，卸载后取消等待", async () => {
  useSettingsStore.getState().setMaterial("standard");
  await render();
  const input = container.querySelector("input")!;
  await act(async () => useSettingsStore.getState().setMaterial("frosted"));
  expect(preload).not.toHaveBeenCalled();
  expect(status()).toBeNull();
  await act(async () => useSettingsStore.getState().setMaterial("liquid"));
  expect(status()).toBe("pending");
  expect(container.querySelector("input")).toBe(input);
  await act(async () => root.render(null));
  await act(async () => vi.advanceTimersByTimeAsync(5000));
  expect(frames.size).toBe(0);
  expect(container.childElementCount).toBe(0);
});
