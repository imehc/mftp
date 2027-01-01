// @vitest-environment happy-dom

import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SshKnownHost } from "~/bindings";
import { TooltipProvider } from "~/components/ui/tooltip";
import { LiquidPageScope } from "~/components/workbench/LiquidPageScope";
import { copyPlainText } from "~/lib/clipboard";
import { pickFilePathNative } from "~/lib/files";
import * as ipc from "~/lib/ipc";
import { useHostsStore } from "~/store/hosts";
import { useSettingsStore } from "~/store/settings";

import KeyManager from "./KeyManager";

const platform = vi.hoisted(() => ({ desktop: true }));

vi.mock("~/lib/platform", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/lib/platform")>()),
  isDesktopPlatform: () => platform.desktop,
}));
vi.mock("~/lib/use-desktop-layout", () => ({
  useDesktopLayout: () => platform.desktop,
}));
vi.mock("~/lib/clipboard", () => ({ copyPlainText: vi.fn() }));
vi.mock("~/lib/files", () => ({
  pickFilePathNative: vi.fn(),
  baseName: (value: string) => value.split("/").at(-1),
}));
vi.mock("~/lib/ipc", () => ({
  keysList: vi.fn(),
  sshKnownHostsList: vi.fn(),
  sshKnownHostDelete: vi.fn(),
}));
vi.mock("~/components/liquid-glass/dialog/MaterialDialogSurface", () => ({
  MaterialDialogSurface: () => null,
  preloadLiquidDialogSurface: async () => ({ default: () => null }),
}));
vi.mock("~/components/liquid-glass/surface/MaterialLayer", () => ({
  MaterialLayer: () => null,
}));
vi.mock("~/components/liquid-glass/preload", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("~/components/liquid-glass/preload")
  >()),
  loadLiquidActions: async () => ({ default: () => null }),
  loadLiquidLens: async () => ({ default: () => null }),
}));

const knownHost: SshKnownHost = {
  host: "example.test",
  port: 20000,
  keyType: "ssh-ed25519",
  fingerprint: "SHA256:test-fixture-fingerprint",
  publicKey: "test-public-key",
  trustedAt: 0,
};

let container: HTMLDivElement;
let root: Root;
let client: QueryClient;
const openChanged = vi.fn();
const importKey = vi.fn();
const deleteKey = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  platform.desktop = true;
  i18n.loadAndActivate({ locale: "zh-CN", messages: {} });
  useSettingsStore.getState().setMaterial("liquid");
  useHostsStore.setState({
    keys: [
      {
        id: "key-1",
        label: "id_ed25519",
        filename: "key-1",
        hasPassphrase: false,
        createdAt: 0,
      },
    ],
    importKey,
    deleteKey,
  });
  importKey.mockResolvedValue({ id: "imported" });
  deleteKey.mockResolvedValue(undefined);
  vi.mocked(ipc.sshKnownHostsList).mockResolvedValue([knownHost]);
  vi.mocked(ipc.sshKnownHostDelete).mockResolvedValue(undefined);
  vi.mocked(copyPlainText).mockResolvedValue(undefined);
  vi.mocked(pickFilePathNative).mockResolvedValue("/isolated/fixture_key");
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  client.setQueryData(["ssh-known-hosts"], [knownHost]);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  client.clear();
  useSettingsStore.getState().setMaterial("standard");
  useHostsStore.setState(useHostsStore.getInitialState());
  vi.unstubAllGlobals();
});

async function renderManager() {
  await act(async () => {
    root.render(
      <I18nProvider i18n={i18n}>
        <QueryClientProvider client={client}>
          <TooltipProvider>
            <LiquidPageScope>
              <KeyManager open onOpenChange={openChanged} />
            </LiquidPageScope>
          </TooltipProvider>
        </QueryClientProvider>
      </I18nProvider>,
    );
    await vi.dynamicImportSettled();
  });
}

function button(label: string) {
  const found = Array.from(
    document.querySelectorAll<HTMLButtonElement>("button"),
  ).find(
    (element) =>
      element.getAttribute("aria-label") === label ||
      element.textContent?.trim() === label,
  );
  if (!found) throw new Error(`找不到按钮 ${label}`);
  return found;
}

async function click(target: HTMLElement) {
  await act(async () => {
    target.dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, button: 0 }),
    );
    target.click();
  });
}

async function selectKnownHosts() {
  await click(button("已知主机"));
}

describe("密钥管理液态玻璃适配", () => {
  it("桌面液态页采用共享分段、关闭和警示删除按钮，并保持关闭回调", async () => {
    await renderManager();
    expect(
      document.querySelector("[data-ssh-key-manager][data-liquid-page]"),
    ).not.toBeNull();
    expect(
      document
        .querySelector('[role="tablist"]')
        ?.getAttribute("data-material-tabs"),
    ).toBe("md");
    expect(button("关闭").getAttribute("data-variant")).toBe("outline");
    expect(button("删除").getAttribute("data-variant")).toBe("destructive");
    expect(button("删除").className).not.toContain("opacity-0");
    await click(button("关闭"));
    expect(openChanged).toHaveBeenCalledExactlyOnceWith(false);
  });

  it("选择私钥后仍沿用原表单的文件名、口令选择和导入调用", async () => {
    await renderManager();
    await click(button("选择"));
    expect(pickFilePathNative).toHaveBeenCalledOnce();
    expect(
      document.querySelector<HTMLInputElement>("#key-source-path")?.value,
    ).toBe("/isolated/fixture_key");
    expect(document.querySelector<HTMLInputElement>("#key-label")?.value).toBe(
      "fixture_key",
    );
    await click(document.querySelector<HTMLElement>("#key-has-passphrase")!);
    await click(button("导入密钥"));
    expect(importKey).toHaveBeenCalledExactlyOnceWith(
      "fixture_key",
      "/isolated/fixture_key",
      true,
    );
  });

  it("复制和移除共用紧凑动作组，复制精确指纹并在确认后才移除信任", async () => {
    await renderManager();
    await selectKnownHosts();
    const copy = button("复制指纹");
    const remove = button("移除信任");
    expect(copy.closest('[role="toolbar"]')).toBe(
      remove.closest('[role="toolbar"]'),
    );
    expect(copy.getAttribute("data-variant")).toBe("ghost");
    expect(remove.hasAttribute("data-destructive")).toBe(true);
    expect(copy.getAttribute("data-size")).toBe(
      remove.getAttribute("data-size"),
    );
    await click(copy);
    expect(copyPlainText).toHaveBeenCalledExactlyOnceWith(
      knownHost.fingerprint,
    );
    expect(button("已复制")).toBe(copy);
    await click(remove);
    expect(ipc.sshKnownHostDelete).not.toHaveBeenCalled();
    expect(
      document.querySelector('[role="alertdialog"]')?.textContent,
    ).toContain("example.test:20000");
    await click(button("取消"));
    expect(ipc.sshKnownHostDelete).not.toHaveBeenCalled();
    await click(remove);
    await click(button("移除"));
    expect(ipc.sshKnownHostDelete).toHaveBeenCalledExactlyOnceWith(
      "example.test",
      20000,
    );
  });

  it("页签切换按正文重建绘制代次，导航不进入准备区域且导入草稿保留", async () => {
    await renderManager();
    await click(button("选择"));
    await click(document.querySelector<HTMLElement>("#key-has-passphrase")!);
    const tabs = document.querySelector('[role="tablist"]');
    expect(tabs?.closest('[data-material-paint-generation="keys"]')).toBeNull();
    expect(tabs?.closest("[data-material-portal-region]")).not.toBeNull();
    expect(
      document
        .querySelector(
          '[data-material-paint-generation="keys"] [role="tabpanel"]',
        )
        ?.hasAttribute("data-material-paint-region"),
    ).toBe(true);
    await selectKnownHosts();
    expect(
      document.querySelector('[data-material-paint-generation="known-hosts"]'),
    ).not.toBeNull();
    await click(button("私钥"));
    expect(document.querySelector('[role="tablist"]')).toBe(tabs);
    expect(
      document.querySelector('[data-material-paint-generation="keys"]'),
    ).not.toBeNull();
    expect(
      document.querySelector<HTMLInputElement>("#key-source-path")?.value,
    ).toBe("/isolated/fixture_key");
    expect(document.querySelector<HTMLInputElement>("#key-label")?.value).toBe(
      "fixture_key",
    );
    expect(
      document
        .querySelector("#key-has-passphrase")
        ?.getAttribute("aria-checked"),
    ).toBe("true");
  });

  it("删除私钥保留确认流程，取消不会调用后端", async () => {
    await renderManager();
    await click(button("删除"));
    expect(deleteKey).not.toHaveBeenCalled();
    await click(button("取消"));
    expect(deleteKey).not.toHaveBeenCalled();
  });

  it.each([
    { material: "standard", desktop: true },
    { material: "frosted", desktop: true },
    { material: "liquid", desktop: false },
  ] as const)(
    "$material 材质、桌面平台 $desktop 时保留未接入入口的样式",
    async ({ material, desktop }) => {
      platform.desktop = desktop;
      useSettingsStore.getState().setMaterial(material);
      await renderManager();
      expect(document.querySelector("[data-ssh-key-manager]")).toBeNull();
      expect(
        document
          .querySelector('[role="tablist"]')
          ?.getAttribute("data-variant"),
      ).toBe("line");
      expect(button("删除").getAttribute("data-variant")).toBe("ghost");
      expect(
        document
          .querySelector('[data-slot="sheet-close"]')
          ?.getAttribute("data-variant"),
      ).toBe("ghost");
      await selectKnownHosts();
      expect(button("移除信任").closest('[role="toolbar"]')).toBeNull();
    },
  );
});
