// @vitest-environment happy-dom
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

import QueryProvider from "~/app/QueryProvider";
import { selectionAction, selectionStatus } from "~/lib/ipc";
import { createAppQueryClient } from "~/lib/query-client";

import { SelectionSetting } from "./integration";

vi.mock("@tauri-apps/api/core", () => ({ isTauri: () => true }));
vi.mock("~/lib/platform", () => ({ isMacosPlatform: () => true }));
vi.mock("~/lib/ipc", () => ({
  selectionAction: vi.fn(),
  selectionStatus: vi.fn(),
}));

it("未获授权时开关保持关闭，授权并启动后点亮，撤销后关闭", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  i18n.loadAndActivate({ locale: "zh-CN", messages: {} });
  const host = document.createElement("div");
  const root = createRoot(host);
  const client = createAppQueryClient();
  const status = {
    enabled: true,
    paused: false,
    trusted: false,
    permissionApp: "MFTP QA",
  };
  vi.mocked(selectionStatus).mockResolvedValue(status);
  vi.mocked(selectionAction).mockResolvedValue(undefined);

  try {
    await act(async () =>
      root.render(
        <I18nProvider i18n={i18n}>
          <QueryProvider client={client}>
            <SelectionSetting />
          </QueryProvider>
        </I18nProvider>,
      ),
    );
    const toggle = host.querySelector<HTMLButtonElement>('[role="switch"]')!;
    await vi.waitFor(() => expect(toggle.disabled).toBe(false));
    expect(host.textContent).toBe("划词翻译");
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    await act(async () => toggle.click());
    expect(vi.mocked(selectionAction).mock.calls).toEqual([
      [{ kind: "enable", enabled: true }],
      [{ kind: "openAccessibility" }],
    ]);
    expect(toggle.getAttribute("aria-checked")).toBe("false");

    vi.mocked(selectionStatus).mockResolvedValue({ ...status, trusted: true });
    await act(async () => {
      await client.refetchQueries();
    });
    await vi.waitFor(() =>
      expect(toggle.getAttribute("aria-checked")).toBe("true"),
    );
    await act(async () => toggle.click());
    expect(selectionAction).toHaveBeenLastCalledWith({
      kind: "enable",
      enabled: false,
    });
    vi.mocked(selectionStatus).mockResolvedValue(status);
    await act(async () => {
      await client.refetchQueries();
    });
    await vi.waitFor(() =>
      expect(toggle.getAttribute("aria-checked")).toBe("false"),
    );
  } finally {
    await act(async () => root.unmount());
    client.clear();
    vi.unstubAllGlobals();
  }
});
