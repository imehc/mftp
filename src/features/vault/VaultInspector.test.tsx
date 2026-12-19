// @vitest-environment happy-dom
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { VaultEntry } from "~/types";

import VaultInspector from "./VaultInspector";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const entryA: VaultEntry = {
  id: "a",
  title: "账号 A",
  url: null,
  username: "alice",
  password: "secret-password-A",
  category: null,
  notes: null,
  createdAt: 1,
  updatedAt: 1,
};

const entryB: VaultEntry = {
  id: "b",
  title: "账号 B",
  url: null,
  username: "bob",
  password: "secret-password-B",
  category: null,
  notes: null,
  createdAt: 2,
  updatedAt: 2,
};

describe("密码本详情密码显隐隔离", () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    i18n.loadAndActivate({ locale: "zh-CN", messages: {} });
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    host.remove();
  });

  it("查看 A 密码后切换至 B 时自动重新掩码隐藏", async () => {
    const common = {
      mode: "view" as const,
      categories: [],
      busy: false,
      showBack: false,
      onBack: vi.fn(),
      onStartCreate: vi.fn(),
      onStartEdit: vi.fn(),
      onCancelEdit: vi.fn(),
      onSubmit: vi.fn().mockResolvedValue(undefined),
      onDelete: vi.fn(),
    };

    await act(async () => {
      root.render(
        <I18nProvider i18n={i18n}>
          <VaultInspector {...common} entry={entryA} />
        </I18nProvider>,
      );
    });

    expect(host.textContent).not.toContain("secret-password-A");
    const toggle = host.querySelector<HTMLButtonElement>(
      'button[aria-label="显示密码"]',
    );
    expect(toggle).not.toBeNull();
    await act(async () => {
      toggle!.click();
    });
    expect(host.textContent).toContain("secret-password-A");

    await act(async () => {
      root.render(
        <I18nProvider i18n={i18n}>
          <VaultInspector {...common} entry={entryB} />
        </I18nProvider>,
      );
    });
    expect(host.textContent).not.toContain("secret-password-B");
    expect(host.textContent).toContain("••••••••••••");
  });
});
