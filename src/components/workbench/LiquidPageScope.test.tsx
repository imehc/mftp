// @vitest-environment happy-dom

import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "~/components/ui/popover";
import { isDesktopPlatform } from "~/lib/platform";
import { useSettingsStore } from "~/store/settings";

import { LiquidPageScope, useLiquidPageActive } from "./LiquidPageScope";

vi.mock("~/lib/platform", () => ({ isDesktopPlatform: vi.fn(() => true) }));
vi.mock("~/components/liquid-glass/popup/MaterialPopup", () => ({
  MaterialPopupProvider: ({ children }: { children: ReactNode }) => children,
  MaterialPopupTriggerScope: ({ children }: { children: ReactNode }) =>
    children,
  MaterialPopupAnchor: () => null,
  MaterialPopupSurface: () => null,
}));

let host: HTMLDivElement;
let root: Root;
let previous: ReturnType<typeof useSettingsStore.getState>["material"];

function Content() {
  const active = useLiquidPageActive();
  return <input data-active={String(active)} defaultValue="未保存草稿" />;
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.mocked(isDesktopPlatform).mockReturnValue(true);
  previous = useSettingsStore.getState().material;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  useSettingsStore.setState({ material: previous });
  vi.unstubAllGlobals();
});

it("接入资格、平台和材质共同决定生效且材质往返保留节点", async () => {
  useSettingsStore.setState({ material: "standard" });
  await act(async () =>
    root.render(
      <LiquidPageScope>
        <Content />
      </LiquidPageScope>,
    ),
  );
  const input = host.querySelector("input")!;
  input.focus();
  input.setSelectionRange(1, 3);
  expect(host.querySelector("[data-liquid-page]")).not.toBeNull();
  for (const material of ["standard", "liquid", "frosted", "liquid"] as const) {
    await act(async () => useSettingsStore.setState({ material }));
    expect(host.querySelector("input")).toBe(input);
    expect(input.dataset.active).toBe(String(material === "liquid"));
    expect(document.activeElement).toBe(input);
    expect([input.selectionStart, input.selectionEnd]).toEqual([1, 3]);
  }
  await act(async () => root.render(<Content />));
  expect(host.querySelector("input")?.dataset.active).toBe("false");
  expect(host.querySelector("[data-liquid-page]")).toBeNull();
});

it("Portal 显式延续所属页面但不继承主栏标记，移动端不接入", async () => {
  for (const desktop of [true, false]) {
    vi.mocked(isDesktopPlatform).mockReturnValue(desktop);
    await act(async () =>
      root.render(
        <LiquidPageScope>
          <div data-liquid-toolbar="">
            <Popover open>
              <PopoverTrigger>菜单</PopoverTrigger>
              <PopoverContent>
                <Content />
              </PopoverContent>
            </Popover>
          </div>
        </LiquidPageScope>,
      ),
    );
    const portal = document.querySelector('[data-slot="popover-content"]')!;
    expect(host.contains(portal)).toBe(false);
    expect(portal.hasAttribute("data-liquid-page")).toBe(desktop);
    expect(portal.closest("[data-liquid-toolbar]")).toBeNull();
    expect(host.querySelector("[data-liquid-page]") !== null).toBe(desktop);
  }
});
