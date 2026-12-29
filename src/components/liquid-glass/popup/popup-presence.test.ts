// @vitest-environment happy-dom

import { afterEach, expect, it, vi } from "vitest";

import { bindPopupPresence } from "./popup-presence";

class TestAnimation {
  finish = vi.fn();
  constructor(public animationName: string) {}
}

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

function fixture() {
  vi.stubGlobal("CSSAnimation", TestAnimation);
  const anchor = document.createElement("button");
  const panel = document.createElement("div");
  panel.dataset.state = "open";
  panel.innerHTML =
    "<div data-glass-list><div role=option>一</div><div role=option>二</div></div><span data-glass-hold></span>";
  const hold = new TestAnimation("material-popup-presence");
  const other = new TestAnimation("business-animation");
  panel.getAnimations = () => [hold, other] as unknown as Animation[];
  document.body.append(anchor, panel);
  return { anchor, panel, hold, other };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

it("引擎就绪后映射生命周期，快速重开忽略旧的收回完成事件", async () => {
  const { anchor, panel, hold, other } = fixture();
  const cleanup = bindPopupPresence(anchor, panel);
  expect(panel.hasAttribute("data-glass-popup")).toBe(false);
  anchor.setAttribute("data-glass-ready", "");
  await flush();
  expect(panel.hasAttribute("data-glass-popup")).toBe(true);
  expect(panel.hasAttribute("data-open")).toBe(true);
  panel.dataset.state = "closed";
  await flush();
  expect(panel.hasAttribute("data-ending-style")).toBe(true);
  const finished = () =>
    panel.querySelector("[data-glass-hold]")!.dispatchEvent(
      new AnimationEvent("animationend", {
        bubbles: true,
        animationName: "glass-hold",
      }),
    );
  finished();
  expect(hold.finish).toHaveBeenCalledOnce();
  expect(other.finish).not.toHaveBeenCalled();
  panel.dataset.state = "open";
  await flush();
  finished();
  expect(hold.finish).toHaveBeenCalledOnce();
  expect(panel.hasAttribute("data-ending-style")).toBe(false);
  cleanup();
});

it("上下文丢失或退出清理只结束材质动画，保留原属性与样式", async () => {
  const { anchor, panel, hold, other } = fixture();
  anchor.setAttribute("data-glass-ready", "");
  panel.setAttribute("data-glass-skip", "existing");
  panel.style.setProperty("--glass-items", "old", "important");
  const list = panel.querySelector<HTMLElement>("[data-glass-list]")!;
  list.style.setProperty("--glass-soft", "blur(0px)");
  const cleanup = bindPopupPresence(anchor, panel);
  panel.style.setProperty("--glass-items", "99");
  list.style.setProperty("--glass-soft", "blur(4px)");
  panel.dataset.state = "closed";
  await flush();
  panel.setAttribute("data-glass-off", "");
  await flush();
  expect(hold.finish).toHaveBeenCalledOnce();
  expect(panel.hasAttribute("data-material-popup-active")).toBe(false);
  cleanup();
  expect(other.finish).not.toHaveBeenCalled();
  expect(panel.getAttribute("data-glass-skip")).toBe("existing");
  expect(panel.style.getPropertyValue("--glass-items")).toBe("old");
  expect(panel.style.getPropertyPriority("--glass-items")).toBe("important");
  expect(list.style.getPropertyValue("--glass-soft")).toBe("blur(0px)");
  expect(
    panel
      .querySelector<HTMLElement>("[role=option]")!
      .style.getPropertyValue("--glass-i"),
  ).toBe("");
  expect(panel.hasAttribute("data-open")).toBe(false);
});
