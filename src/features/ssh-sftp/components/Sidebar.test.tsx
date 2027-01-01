// @vitest-environment happy-dom

import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { act, type ComponentProps, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TooltipProvider } from "~/components/ui/tooltip";
import { LiquidPageScope } from "~/components/workbench/LiquidPageScope";
import { useHostsStore } from "~/store/hosts";
import { useSettingsStore } from "~/store/settings";
import type { Host, Session } from "~/types";

import Sidebar from "./Sidebar";

const platform = vi.hoisted(() => ({ desktop: true }));

vi.mock("~/lib/platform", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/lib/platform")>()),
  isDesktopPlatform: () => platform.desktop,
}));
vi.mock("~/features/ssh-sftp/SshSftpMaterial", () => ({
  useSshPaneScroll: () => ({ ref: undefined }),
}));
vi.mock("~/components/liquid-glass/preload", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("~/components/liquid-glass/preload")
  >()),
  loadLiquidActions: async () => ({ default: () => null }),
  loadLiquidPopup: async () => ({ default: () => null }),
}));
vi.mock("~/components/liquid-glass/surface/MaterialLayer", () => ({
  MaterialLayer: () => null,
}));
vi.mock("./hosts/HostRow", () => ({
  default: ({ host }: { host: Host }) => (
    <span data-test-host={host.id}>{host.label}</span>
  ),
}));
vi.mock("./hosts/SortableHostRow", () => ({
  default: ({ children }: { children: ReactNode }) => <li>{children}</li>,
}));

i18n.load("zh-CN", {});
i18n.activate("zh-CN");

const hosts: Host[] = [
  {
    id: "production",
    label: "生产服务器",
    host: "production.example.test",
    username: "admin",
    port: 22,
    authType: "password",
    createdAt: 0,
    updatedAt: 0,
  },
  {
    id: "test",
    label: "测试服务器",
    host: "test.example.test",
    username: "tester",
    port: 22,
    authType: "password",
    createdAt: 0,
    updatedAt: 0,
  },
];
const connectedSession: Session = {
  id: "session-production",
  hostId: "production",
  title: "生产服务器",
  status: "connected",
  view: "terminal",
};

let container: HTMLDivElement;
let root: Root;
let props: ComponentProps<typeof Sidebar>;

beforeEach(() => {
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
  useSettingsStore.getState().setMaterial("liquid");
  useHostsStore.setState({ hosts, loading: false, loadError: null });
  props = {
    activeId: null,
    sessionByHost: new Map([["production", connectedSession]]),
    disconnecting: new Set(),
    onConnect: vi.fn(),
    onDisconnect: vi.fn(),
    onCopyAddress: vi.fn(),
    onCreateHost: vi.fn(),
    onEditHost: vi.fn(),
    onDeleteHost: vi.fn(),
    onOpenKeys: vi.fn(),
    onReorder: vi.fn().mockResolvedValue(undefined),
  };
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  useSettingsStore.getState().setMaterial("standard");
  useHostsStore.setState({ hosts: [] });
  vi.unstubAllGlobals();
});

async function renderSidebar(
  overrides: Partial<typeof props> = {},
  scoped = true,
) {
  props = { ...props, ...overrides };
  await act(async () => {
    root.render(
      <I18nProvider i18n={i18n}>
        <TooltipProvider>
          {scoped ? (
            <LiquidPageScope>
              <Sidebar {...props} />
            </LiquidPageScope>
          ) : (
            <Sidebar {...props} />
          )}
        </TooltipProvider>
      </I18nProvider>,
    );
    await vi.dynamicImportSettled();
  });
}

function button(label: string) {
  const target = document.querySelector<HTMLButtonElement>(
    `button[aria-label="${label}"]`,
  );
  if (!target) throw new Error(`找不到按钮 ${label}`);
  return target;
}

function menuItem(label: string) {
  const target = Array.from(
    document.querySelectorAll<HTMLElement>(
      '[role="menuitem"], [role="menuitemradio"]',
    ),
  ).find((item) => item.textContent?.startsWith(label));
  if (!target) throw new Error(`找不到菜单项 ${label}`);
  return target;
}

async function click(target: HTMLElement) {
  await act(async () => {
    target.dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        button: 0,
        pointerType: "mouse",
      }),
    );
    target.click();
  });
}

async function key(target: HTMLElement, value: string) {
  await act(async () => {
    target.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: value,
        bubbles: true,
        cancelable: true,
      }),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function visibleHosts() {
  return Array.from(container.querySelectorAll("[data-test-host]")).map(
    (element) => element.getAttribute("data-test-host"),
  );
}

describe("SSH 主机列表工具栏", () => {
  it("桌面液态模式将搜索和固定操作放在同一栏，新建与密钥操作各触发一次", async () => {
    await renderSidebar();
    const toolbar = container.querySelector("[data-ssh-host-toolbar]");
    expect(toolbar?.querySelector('[aria-label="搜索主机"]')).not.toBeNull();
    expect(toolbar?.querySelector('[role="toolbar"]')).not.toBeNull();
    expect(toolbar?.querySelectorAll("button")).toHaveLength(2);
    expect(container.querySelector("[data-ssh-host-scope]")).toBeNull();
    await click(button("新建主机"));
    expect(props.onCreateHost).toHaveBeenCalledOnce();

    await click(button("更多主机操作"));
    expect(menuItem("全部").textContent).toBe("全部2");
    expect(menuItem("已连接").textContent).toBe("已连接1");
    expect(
      document.querySelector('[role="menu"][data-liquid-page]'),
    ).not.toBeNull();
    await click(menuItem("密钥管理"));
    expect(props.onOpenKeys).toHaveBeenCalledOnce();
  });

  it("菜单筛选与提示同步，连接数归零后显示全部并保留原有恢复逻辑", async () => {
    await renderSidebar();
    await click(button("更多主机操作"));
    await click(menuItem("已连接"));
    expect(visibleHosts()).toEqual(["production"]);
    expect(
      button("更多主机操作，当前仅显示已连接主机").querySelector(
        "[data-ssh-host-filter-active]",
      ),
    ).not.toBeNull();

    await renderSidebar({ sessionByHost: new Map() });
    expect(visibleHosts()).toEqual(["production", "test"]);
    expect(container.querySelector("[data-ssh-host-filter-active]")).toBeNull();
    await click(button("更多主机操作"));
    expect(document.querySelector('[role="menuitemradio"]')).toBeNull();
    await key(menuItem("密钥管理"), "Escape");

    await renderSidebar({
      sessionByHost: new Map([["production", connectedSession]]),
    });
    expect(visibleHosts()).toEqual(["production"]);
    await click(button("更多主机操作，当前仅显示已连接主机"));
    expect(menuItem("已连接").getAttribute("aria-checked")).toBe("true");
    await click(menuItem("全部"));
    expect(visibleHosts()).toEqual(["production", "test"]);
    expect(container.querySelector("[data-ssh-host-filter-active]")).toBeNull();
  });

  it("搜索、清空和材质往返保持输入节点、焦点与选区", async () => {
    await renderSidebar();
    const input = container.querySelector<HTMLInputElement>(
      'input[type="search"]',
    )!;
    await act(async () => {
      input.focus();
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!.call(input, "生产");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.setSelectionRange(1, 2);
    });
    expect(visibleHosts()).toEqual(["production"]);
    expect(container.querySelectorAll('[role="toolbar"] button')).toHaveLength(
      2,
    );

    for (const material of ["standard", "frosted", "liquid"] as const) {
      await act(async () => useSettingsStore.getState().setMaterial(material));
      expect(container.querySelector('input[type="search"]')).toBe(input);
      expect(document.activeElement).toBe(input);
      expect(input.value).toBe("生产");
      expect([input.selectionStart, input.selectionEnd]).toEqual([1, 2]);
      expect(visibleHosts()).toEqual(["production"]);
    }
    await click(button("清除搜索"));
    expect(input.value).toBe("");
    expect(visibleHosts()).toEqual(["production", "test"]);
  });

  it("方向键进入更多菜单，Esc 关闭后将焦点还给原按钮", async () => {
    await renderSidebar();
    const create = button("新建主机");
    const more = button("更多主机操作");
    await act(async () => create.focus());
    await key(create, "ArrowRight");
    expect(document.activeElement).toBe(more);
    await key(more, "ArrowDown");
    expect(document.querySelector('[role="menu"]')).not.toBeNull();
    await key(menuItem("密钥管理"), "Escape");
    expect(document.querySelector('[role="menu"]')).toBeNull();
    await vi.waitFor(() => expect(document.activeElement).toBe(more));
    expect(props.onCreateHost).not.toHaveBeenCalled();
    expect(props.onOpenKeys).not.toHaveBeenCalled();
  });

  it.each([
    { label: "标准桌面", material: "standard", desktop: true, overlay: false },
    { label: "磨砂桌面", material: "frosted", desktop: true, overlay: false },
    { label: "桌面抽屉", material: "liquid", desktop: true, overlay: true },
    { label: "移动抽屉", material: "liquid", desktop: false, overlay: true },
  ] as const)(
    "$label 保留原入口与筛选布局",
    async ({ material, desktop, overlay }) => {
      platform.desktop = desktop;
      useSettingsStore.getState().setMaterial(material);
      await renderSidebar({ overlay });
      expect(container.querySelector("[data-ssh-host-toolbar]")).toBeNull();
      expect(
        container.querySelector('[aria-label^="更多主机操作"]'),
      ).toBeNull();
      expect(visibleHosts()).toEqual(["production", "test"]);
      if (overlay) {
        expect(button("密钥管理")).not.toBeNull();
        expect(button("新建主机")).not.toBeNull();
        expect(button("关闭")).not.toBeNull();
        expect(container.querySelector("[data-ssh-host-scope]")).not.toBeNull();
      } else {
        expect(container.textContent).toContain("全部");
        expect(container.textContent).toContain("已连接");
      }
    },
  );

  it("主机列表为空时仍保留新建和密钥入口", async () => {
    useHostsStore.setState({ hosts: [] });
    await renderSidebar({ sessionByHost: new Map() });
    expect(container.textContent).toContain("暂无主机");
    await click(button("更多主机操作"));
    expect(menuItem("密钥管理")).not.toBeNull();
    expect(document.querySelector('[role="menuitemradio"]')).toBeNull();
  });

  it("未声明液态页面归属的入口保留原独立动作和筛选", async () => {
    await renderSidebar({}, false);
    expect(button("新建主机")).not.toBeNull();
    expect(button("密钥管理")).not.toBeNull();
    expect(container.querySelector('[aria-label="更多主机操作"]')).toBeNull();
    expect(container.querySelector("[data-ssh-host-scope]")).not.toBeNull();
  });
});
