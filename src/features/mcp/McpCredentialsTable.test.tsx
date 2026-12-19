import { setupI18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { McpCredential } from "~/bindings";

import McpCredentialsTable from "./McpCredentialsTable";

const credential: McpCredential = {
  id: "cred-1",
  name: "Claude Desktop",
  createdAt: 1,
  grants: {
    "*": { read: true, write: true, delete: false },
  },
};

function markup(item: McpCredential = credential) {
  const i18n = setupI18n({ locale: "zh-CN", messages: { "zh-CN": {} } });
  return renderToStaticMarkup(
    <I18nProvider i18n={i18n}>
      <McpCredentialsTable
        credentials={[item]}
        disabled={false}
        available
        onAdd={vi.fn()}
        onEdit={vi.fn()}
        onAction={vi.fn()}
      />
    </I18nProvider>,
  );
}

describe("MCP 客户端授权列表", () => {
  it("采用扁平单行表头并清晰区分客户端数量与已授权状态", () => {
    const rendered = markup();
    expect(rendered).toContain("1 个客户端");
    expect(rendered).toContain("授权名称");
    expect(rendered).toContain("读取");
    expect(rendered).toContain("写入");
    expect(rendered).toContain("删除");
    expect(rendered).toContain("操作");
    expect(rendered).toContain("Claude Desktop");
    expect(rendered).not.toContain("mftp_mcp_1234");
    expect(rendered.match(/aria-label="已授权"/g)).toHaveLength(2);
    expect(rendered.match(/aria-label="未授权"/g)).toHaveLength(1);
    expect(rendered).not.toContain('rowSpan="2"');
    expect(rendered).not.toMatch(/\bborder-r\b/);
  });

  it("旧授权明确提示更新而不自动展示为全部模块", () => {
    const rendered = markup({
      ...credential,
      grants: { todo: { read: true, write: false, delete: false } },
    });
    expect(rendered).toContain("旧版授权（需更新）");
    expect(rendered.match(/aria-label="已授权"/g)).toHaveLength(1);
  });

  it("旧版不同模块权限不伪造统一勾号", () => {
    const rendered = markup({
      ...credential,
      grants: {
        todo: { read: true, write: true, delete: false },
        vault: { read: true, write: false, delete: false },
      },
    });
    expect(rendered).toContain("旧版授权（需更新）");
    expect(rendered.match(/aria-label="权限不一致，需更新授权"/g)).toHaveLength(
      3,
    );
  });
});
