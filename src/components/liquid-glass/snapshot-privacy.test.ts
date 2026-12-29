// @vitest-environment happy-dom

import { expect, it } from "vitest";

import { excludePageFromGlassSnapshot } from "./snapshot-privacy";

it("多个透镜只开放装饰色场，门户排除取样且最后释放时恢复原标记", async () => {
  document.body.removeAttribute("data-glass-skip");
  const app = document.createElement("div");
  app.textContent = "不能进入取样的业务文字";
  document.body.append(app);
  const first = excludePageFromGlassSnapshot();
  const second = excludePageFromGlassSnapshot();
  expect(app.hasAttribute("data-glass-skip")).toBe(true);
  expect(
    document
      .querySelector("[data-material-scene]")
      ?.hasAttribute("data-glass-skip"),
  ).toBe(false);
  const portal = document.createElement("div");
  document.body.append(portal);
  await Promise.resolve();
  expect(portal.hasAttribute("data-glass-skip")).toBe(true);
  first();
  first();
  expect(app.hasAttribute("data-glass-skip")).toBe(true);
  second();
  expect(document.body.hasAttribute("data-glass-skip")).toBe(false);
  expect(app.hasAttribute("data-glass-skip")).toBe(false);
  expect(portal.hasAttribute("data-glass-skip")).toBe(false);
  expect(document.querySelector("[data-material-scene]")).toBeNull();
  app.remove();
  portal.remove();
  document.body.setAttribute("data-glass-skip", "existing");
  const release = excludePageFromGlassSnapshot();
  release();
  expect(document.body.getAttribute("data-glass-skip")).toBe("existing");
  document.body.removeAttribute("data-glass-skip");
});
