import { setupI18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { McpCredential } from "~/bindings";

import type { PresentedModule } from "./catalog-presentation";
import McpCredentialsTable from "./McpCredentialsTable";

const modules: PresentedModule[] = [
  {
    id: "todo",
    title: "待办事项",
    tools: [
      {
        title: "查询待办列表",
        name: "todo_list",
        description: "Read",
        permission: "read",
      },
    ],
  },
  {
    id: "poetry",
    title: "古诗词",
    tools: [
      {
        title: "搜索诗词",
        name: "poetry_search",
        description: "Read",
        permission: "read",
      },
    ],
  },
];

const credential: McpCredential = {
  id: "cred-1",
  name: "Claude Desktop",
  createdAt: 1,
  grants: {
    todo: { read: true, write: true, delete: false },
  },
};

function markup(item: McpCredential = credential) {
  const i18n = setupI18n({ locale: "zh-CN", messages: { "zh-CN": {} } });
  return renderToStaticMarkup(
    <I18nProvider i18n={i18n}>
      <McpCredentialsTable
        credentials={[item]}
        modules={modules}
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
  it("采用扁平单行表头并展示模块与已授权状态", () => {
    const rendered = markup();
    expect(rendered).toContain("1 个客户端");
    expect(rendered).toContain("授权名称");
    expect(rendered).toContain("模块");
    expect(rendered).toContain("读取");
    expect(rendered).toContain("写入");
    expect(rendered).toContain("删除");
    expect(rendered).toContain("操作");
    expect(rendered).toContain("Claude Desktop");
    expect(rendered).toContain("待办事项");
    expect(rendered).not.toContain("mftp_mcp_1234");
    expect(rendered.match(/aria-label="已授权"/g)).toHaveLength(2);
    expect(rendered.match(/aria-label="未授权"/g)).toHaveLength(1);
    expect(rendered).not.toContain('rowSpan="2"');
    expect(rendered).not.toMatch(/\bborder-r\b/);
  });

  it("跨模块权限不一致时显示部分已授权", () => {
    const rendered = markup({
      ...credential,
      grants: {
        todo: { read: true, write: true, delete: false },
        poetry: { read: true, write: false, delete: false },
      },
    });
    expect(rendered).toContain("待办事项、古诗词");
    expect(rendered.match(/aria-label="已授权"/g)).toHaveLength(1);
    expect(rendered.match(/aria-label="部分模块已授权"/g)).toHaveLength(1);
    expect(rendered.match(/aria-label="未授权"/g)).toHaveLength(1);
  });
});
