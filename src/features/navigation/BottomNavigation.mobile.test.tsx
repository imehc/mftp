// @vitest-environment happy-dom
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { linkOptions } from "@tanstack/react-router";
import { BookMarked, LayoutGrid, Music2, Settings } from "lucide-react";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useDockOffsetStore } from "~/store/dock-offset";

import BottomNavigationMobile from "./BottomNavigation.mobile";
import type { NavigationItem } from "./NavigationItems";

vi.mock("@tanstack/react-router", async () => {
  const actual = await vi.importActual<typeof import("@tanstack/react-router")>(
    "@tanstack/react-router",
  );
  return {
    ...actual,
    useRouter: () => ({
      buildLocation: () => ({ href: "/" }),
      navigate: vi.fn(),
      state: { location: { href: "/" } },
    }),
    Link: ({
      children,
      to,
      ...rest
    }: {
      children: ReactNode;
      to?: string;
      [key: string]: unknown;
    }) => (
      <a href={to ?? "/"} {...rest}>
        {children}
      </a>
    ),
  };
});

const ITEMS: NavigationItem[] = [
  {
    id: "tools",
    title: "工具",
    icon: LayoutGrid,
    link: linkOptions({ to: "/" }),
  },
  {
    id: "library",
    title: "文库",
    icon: BookMarked,
    link: linkOptions({ to: "/library" }),
  },
  {
    id: "music",
    title: "音乐",
    icon: Music2,
    link: linkOptions({ to: "/music" }),
  },
  {
    id: "settings",
    title: "设置",
    icon: Settings,
    link: linkOptions({ to: "/settings" }),
  },
];

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  i18n.loadAndActivate({ locale: "zh-CN", messages: {} });
  useDockOffsetStore.setState({
    bottomNavHeight: 0,
    miniPlayerHeight: 0,
    offset: 0,
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("移动端底部导航栏", () => {
  it("仅展示图标与激活态胶囊，文字以 sr-only 供读屏识别且图标对读屏隐藏", async () => {
    await act(async () => {
      root.render(
        <I18nProvider i18n={i18n}>
          <BottomNavigationMobile items={ITEMS} active="music" />
        </I18nProvider>,
      );
    });

    const nav = container.querySelector<HTMLElement>(
      'nav[data-slot="bottom-navigation"]',
    );
    expect(nav).not.toBeNull();
    const links = Array.from(nav!.querySelectorAll("a"));
    expect(links).toHaveLength(4);

    const activeLink = links.find(
      (a) => a.getAttribute("aria-current") === "page",
    );
    expect(activeLink?.textContent).toBe("音乐");
    expect(
      activeLink?.querySelector(".bg-accent-soft.text-primary"),
    ).not.toBeNull();

    for (const link of links) {
      const srLabel = link.querySelector("span.sr-only");
      expect(srLabel).not.toBeNull();
      expect(srLabel?.textContent).toBe(link.textContent);
    }

    for (const svg of nav!.querySelectorAll("svg")) {
      expect(svg.getAttribute("aria-hidden")).toBe("true");
    }
  });

  it("挂载时向共享浮层存储上报高度并在卸载时清零", async () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
      height: 56,
      width: 390,
      top: 0,
      left: 0,
      bottom: 56,
      right: 390,
      x: 0,
      y: 0,
      toJSON: () => {},
    });

    await act(async () => {
      root.render(
        <I18nProvider i18n={i18n}>
          <BottomNavigationMobile items={ITEMS} active="tools" />
        </I18nProvider>,
      );
    });

    expect(useDockOffsetStore.getState().bottomNavHeight).toBe(56);

    await act(async () => root.unmount());
    expect(useDockOffsetStore.getState().bottomNavHeight).toBe(0);
  });
});
