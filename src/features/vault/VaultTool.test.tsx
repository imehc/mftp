// @vitest-environment happy-dom

import { DndContext, type DragEndEvent } from "@dnd-kit/core";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { act, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { StaticMaterialProvider } from "~/components/liquid-glass/MaterialEffects";
import { vaultEntriesList, vaultEntriesReorder } from "~/lib/ipc";
import { useSettingsStore } from "~/store/settings";
import type { VaultEntry } from "~/types";

import VaultTool from "./VaultTool";

vi.mock("~/lib/ipc", () => ({
  vaultEntriesList: vi.fn(),
  vaultEntriesReorder: vi.fn(),
}));

// 只模拟手势结束，保留真实的手柄、账号列表和排序写入逻辑。
vi.mock("@dnd-kit/core", async (original) => {
  const core = await original<typeof import("@dnd-kit/core")>();
  return {
    ...core,
    DndContext: vi.fn((props: ComponentProps<typeof DndContext>) => (
      <core.DndContext {...props} />
    )),
  };
});

const entries: VaultEntry[] = ["A", "B", "C"].map((id) => ({
  id,
  title: `账号 ${id}`,
  category: id === "B" ? "开发" : "工作",
  createdAt: 1,
  updatedAt: 1,
}));
let host: HTMLDivElement;
let root: Root;

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  i18n.loadAndActivate({ locale: "zh-CN", messages: {} });
  useSettingsStore.setState({ material: "liquid" });
  vi.mocked(vaultEntriesList).mockResolvedValue(entries);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root.render(
      <StaticMaterialProvider>
        <I18nProvider i18n={i18n}>
          <VaultTool />
        </I18nProvider>
      </StaticMaterialProvider>,
    ),
  );
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  useSettingsStore.setState({ material: "standard" });
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

function button(label: string) {
  return host.querySelector<HTMLButtonElement>(
    `[data-vault-toolbar] button[aria-label="${label}"]`,
  )!;
}

function drop(active: string, over: string) {
  const { onDragEnd } = vi.mocked(DndContext).mock.lastCall![0];
  onDragEnd!({ active: { id: active }, over: { id: over } } as DragEndEvent);
}

function expectSelection(id: string, order: string) {
  const rows = [...host.querySelectorAll("[data-vault-row]")];
  const titles = rows.map(
    (row) => row.querySelector("[data-vault-label] span")?.textContent,
  );
  expect(titles).toEqual([...order].map((key) => `账号 ${key}`));
  expect(rows.filter((row) => row.hasAttribute("data-active"))).toEqual([
    rows[order.indexOf(id)],
  ]);
  expect(host.querySelector("[data-vault-heading] h2")?.textContent).toBe(
    `账号 ${id}`,
  );
}

it("默认选中项跟随账号，松手即保存且排序和新建按钮不受保存状态影响", async () => {
  let finish!: (result: VaultEntry[]) => void;
  vi.mocked(vaultEntriesReorder).mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  const sort = button("调整顺序");
  const create = button("新建账号");
  await act(async () => sort.click());
  expect(host.textContent).not.toContain("完成排序");
  expectSelection("A", "ABC");
  const handle = host.querySelector("[data-vault-drag]")!;
  await act(async () => drop("A", "C"));
  expect(vaultEntriesReorder).toHaveBeenCalledWith(["B", "C", "A"]);
  expectSelection("A", "BCA");
  expect(handle.isConnected).toBe(true);
  expect(handle.getAttribute("aria-disabled")).toBe("true");
  expect(button("调整顺序")).toBe(sort);
  expect(button("新建账号")).toBe(create);
  expect(sort.disabled || create.disabled).toBe(false);
  await act(async () => drop("B", "A"));
  await act(async () => finish([entries[1], entries[2], entries[0]]));
  expect(handle.getAttribute("aria-disabled")).toBe("false");
  await act(async () => sort.click());
  expect(host.querySelector("[data-vault-drag]")).toBeNull();
  expect(vaultEntriesReorder).toHaveBeenCalledOnce();
  expectSelection("A", "BCA");
});

it("从搜索结果进入排序时锁定当前账号，移动其他行失败后只还原顺序", async () => {
  vi.mocked(vaultEntriesReorder).mockRejectedValueOnce(new Error("save"));
  const search = host.querySelector<HTMLInputElement>('input[type="search"]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!.call(search, "B");
    search.dispatchEvent(new Event("input", { bubbles: true }));
  });
  expectSelection("B", "B");
  await act(async () => button("调整顺序").click());
  expectSelection("B", "ABC");
  await act(async () => drop("C", "A"));
  expect(vaultEntriesReorder).toHaveBeenCalledWith(["C", "A", "B"]);
  expectSelection("B", "ABC");
});
