// @vitest-environment happy-dom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { MotionProvider } from "~/components/motion";
import {
  clearRecentTriggerOrigin,
  recordTriggerElement,
} from "~/lib/trigger-origin";

import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from "./alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  DialogTrigger,
} from "./dialog";

describe("弹窗页脚表面", () => {
  it("无底色页脚不带背景和负边距", () => {
    const rendered = renderToStaticMarkup(
      <DialogFooter surface="plain">
        <button>确认</button>
      </DialogFooter>,
    );
    expect(rendered).not.toContain("bg-canvas");
    expect(rendered).not.toContain("-mx-5");
    expect(rendered).not.toContain("-mb-5");
    expect(rendered).toContain("border-t");
  });

  it("其他既有弹窗仍沿用默认页脚样式", () => {
    expect(renderToStaticMarkup(<DialogFooter />)).toContain("bg-canvas/75");
  });
});

describe("弹窗源点展开与受控/非受控行为", () => {
  afterEach(() => {
    clearRecentTriggerOrigin();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("非受控 Dialog 通过 Trigger 打开后保留自适应密度作用域与偏置锚点", async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);

    try {
      await act(async () =>
        root.render(
          <MotionProvider>
            <Dialog>
              <DialogTrigger>打开</DialogTrigger>
              <DialogContent showCloseButton={false}>
                <DialogTitle>测试标题</DialogTitle>
                <DialogDescription>测试说明</DialogDescription>
              </DialogContent>
            </Dialog>
          </MotionProvider>,
        ),
      );

      expect(
        document.body.querySelector('[data-slot="dialog-content"]'),
      ).toBeNull();

      const trigger = container.querySelector<HTMLButtonElement>("button")!;
      vi.spyOn(trigger, "getBoundingClientRect").mockReturnValue(
        new DOMRect(80, 60, 80, 32),
      );

      await act(async () => {
        trigger.dispatchEvent(new Event("pointerdown", { bubbles: true }));
        trigger.click();
      });

      const content = document.body.querySelector<HTMLElement>(
        '[data-slot="dialog-content"]',
      );
      expect(content).not.toBeNull();
      expect(content?.className).toContain("ui-density-adaptive");
      expect(content?.style.transformOrigin).toBe("50% 50%");
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  });

  it("受控 AlertDialog 消费最近触发按钮作为展开锚点，无触发源时回退居中", async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);

    const fakeButton = document.createElement("button");
    vi.spyOn(fakeButton, "getBoundingClientRect").mockReturnValue(
      new DOMRect(900, 640, 90, 36),
    );
    recordTriggerElement(fakeButton);

    try {
      await act(async () =>
        root.render(
          <MotionProvider>
            <AlertDialog open>
              <AlertDialogContent>
                <AlertDialogTitle>确认删除</AlertDialogTitle>
                <AlertDialogDescription>此操作不可撤销</AlertDialogDescription>
              </AlertDialogContent>
            </AlertDialog>
          </MotionProvider>,
        ),
      );

      const content = document.body.querySelector<HTMLElement>(
        '[data-slot="alert-dialog-content"]',
      );
      expect(content).not.toBeNull();
      expect(content?.className).toContain("ui-density-adaptive");
      expect(content?.style.transformOrigin).toBe("50% 50%");
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  });
});
