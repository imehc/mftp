// @vitest-environment happy-dom
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { sendMock, ctrlMock, focusMock } = vi.hoisted(() => ({
  sendMock: vi.fn(),
  ctrlMock: vi.fn(() => () => undefined),
  focusMock: vi.fn(),
}));

vi.mock("~/features/ssh-sftp/runtime/terminalRuntime", () => ({
  sendTerminalInput: sendMock,
  setTerminalCtrlModifier: ctrlMock,
  focusTerminal: focusMock,
}));

import MobileTerminalKeyBar from "./MobileTerminalKeyBar";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

describe("移动端 SSH 终端辅助键条", () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    i18n.loadAndActivate({ locale: "zh-CN", messages: {} });
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    sendMock.mockReset();
    ctrlMock.mockReset();
    ctrlMock.mockReturnValue(() => undefined);
    focusMock.mockReset();
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    host.remove();
  });

  it("点击 Esc / ^C / 方向键会转发对应终端控制序列且不强行拉起已收起的软键盘", async () => {
    await act(async () => {
      root.render(
        <I18nProvider i18n={i18n}>
          <MobileTerminalKeyBar sessionId="sess-1" />
        </I18nProvider>,
      );
    });

    const esc = host.querySelector<HTMLButtonElement>(
      'button[aria-label="发送 Esc"]',
    );
    const ctrlC = host.querySelector<HTMLButtonElement>(
      'button[aria-label="发送 Ctrl+C"]',
    );
    const up = host.querySelector<HTMLButtonElement>(
      'button[aria-label="方向键上"]',
    );
    expect(esc).not.toBeNull();
    expect(ctrlC).not.toBeNull();
    expect(up).not.toBeNull();

    await act(async () => {
      esc!.click();
      ctrlC!.click();
      up!.click();
    });

    expect(sendMock.mock.calls).toEqual([
      ["sess-1", "\x1b"],
      ["sess-1", "\x03"],
      ["sess-1", "\x1b[A"],
    ]);
    expect(focusMock).not.toHaveBeenCalled();
  });

  it("点击 Ctrl 键切换粘滞修饰状态并在开启时聚焦终端", async () => {
    await act(async () => {
      root.render(
        <I18nProvider i18n={i18n}>
          <MobileTerminalKeyBar sessionId="sess-2" />
        </I18nProvider>,
      );
    });

    const ctrl = host.querySelector<HTMLButtonElement>(
      'button[aria-label="切换 Ctrl 修饰键"]',
    );
    expect(ctrl?.getAttribute("aria-pressed")).toBe("false");

    await act(async () => {
      ctrl!.click();
    });

    expect(ctrl?.getAttribute("aria-pressed")).toBe("true");
    expect(focusMock).toHaveBeenCalledWith("sess-2");
    expect(ctrlMock).toHaveBeenLastCalledWith(
      "sess-2",
      true,
      expect.any(Function),
    );
  });
});
