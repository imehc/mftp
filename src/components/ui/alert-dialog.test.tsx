// @vitest-environment happy-dom
import type { HTMLMotionProps } from "motion/react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import {
  clearRecentTriggerOrigin,
  recordTriggerPoint,
} from "~/lib/trigger-origin";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "./alert-dialog";

const view = vi.hoisted(() => ({
  wide: false,
  mobile: false,
  motion: vi.fn(),
}));
vi.mock("~/lib/use-desktop-layout", () => ({
  useDesktopLayout: () => view.wide,
}));
vi.mock("~/lib/platform", () => ({ isMobilePlatform: () => view.mobile }));
vi.mock("motion/react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("motion/react")>();
  return {
    ...actual,
    m: {
      div(props: HTMLMotionProps<"div">) {
        if (props.role === "alertdialog")
          view.motion(props.initial, props.exit);
        return <actual.m.div {...props} />;
      },
    },
  };
});

afterEach(() => {
  clearRecentTriggerOrigin();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  view.motion.mockClear();
});

it.each([
  { name: "窄屏", wide: false, mobile: false, direct: true },
  { name: "移动端横屏", wide: true, mobile: true, direct: false },
  { name: "桌面端", wide: true, mobile: false, direct: false },
])("$name 的确认框进退场遵循同一位置规则", async ({ wide, mobile, direct }) => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  view.wide = wide;
  view.mobile = mobile;
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  try {
    recordTriggerPoint(20, 30);
    await act(async () =>
      root.render(
        <AlertDialog defaultOpen={!direct}>
          <AlertDialogTrigger>退出</AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogTitle>退出当前对局？</AlertDialogTitle>
            <AlertDialogDescription>
              当前对局的进度将会丢失。
            </AlertDialogDescription>
            <AlertDialogCancel>取消</AlertDialogCancel>
          </AlertDialogContent>
        </AlertDialog>,
      ),
    );
    if (direct) {
      const trigger = host.querySelector("button")!;
      vi.spyOn(trigger, "getBoundingClientRect").mockReturnValue(
        new DOMRect(12, 10, 40, 40),
      );
      await act(async () => {
        trigger.dispatchEvent(
          new PointerEvent("pointerdown", { bubbles: true }),
        );
        trigger.click();
      });
    }
    const [initial, exit] = view.motion.mock.lastCall!;
    expect(exit).toMatchObject(initial);
    if (mobile || !wide)
      expect(initial).toEqual({ opacity: 0, x: 0, y: 0, scale: 1 });
    else {
      expect(initial.x).toBeLessThan(0);
      expect(initial.y).toBeLessThan(0);
    }
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
