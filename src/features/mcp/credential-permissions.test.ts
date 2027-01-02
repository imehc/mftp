import { describe, expect, it } from "vitest";

import {
  ALL_MODULES,
  availableTools,
  changePermission,
  initialGrants,
  summarizePermission,
} from "./credential-permissions";

const modules = [
  {
    id: "todo",
    title: "待办",
    tools: [
      { name: "todo_list", description: "", permission: "read" as const },
      { name: "todo_create", description: "", permission: "write" as const },
      { name: "todo_delete", description: "", permission: "delete" as const },
    ],
  },
  {
    id: "poetry",
    title: "诗词",
    tools: [
      { name: "poetry_search", description: "", permission: "read" as const },
    ],
  },
];

describe("MCP 模块授权", () => {
  it("新建授权默认只读服务端已开放模块", () => {
    expect(initialGrants(null, modules, ["todo"])).toEqual({
      todo: { read: true, write: false, delete: false },
    });
  });

  it("编辑授权保留分模块权限并展开旧通配授权", () => {
    expect(
      initialGrants(
        {
          id: "old",
          name: "test",
          createdAt: 1,
          grants: {
            [ALL_MODULES]: { read: true, write: true, delete: false },
          },
        },
        modules,
        ["todo", "poetry"],
      ),
    ).toEqual({
      todo: { read: true, write: true, delete: false },
      poetry: { read: true, write: true, delete: false },
    });
    expect(
      initialGrants(
        {
          id: "mixed",
          name: "test",
          createdAt: 1,
          grants: {
            todo: { read: true, write: false, delete: false },
            poetry: { read: true, write: true, delete: false },
          },
        },
        modules,
        ["todo", "poetry"],
      ),
    ).toEqual({
      todo: { read: true, write: false, delete: false },
      poetry: { read: true, write: true, delete: false },
    });
  });

  it("汇总跨模块权限时区分全部、部分和未授权", () => {
    const grants = {
      todo: { read: true, write: true, delete: false },
      poetry: { read: true, write: false, delete: false },
    };
    expect(summarizePermission(grants, "read")).toBe("all");
    expect(summarizePermission(grants, "write")).toBe("some");
    expect(summarizePermission(grants, "delete")).toBe("none");
  });

  it("可用工具按服务端开放范围和权限等级过滤", () => {
    const grants = {
      todo: { read: true, write: true, delete: false },
      poetry: { read: true, write: true, delete: true },
    };
    expect(
      availableTools(modules, grants, ["todo"]).map((module) => ({
        id: module.id,
        tools: module.tools.map((tool) => tool.name),
      })),
    ).toEqual([{ id: "todo", tools: ["todo_list", "todo_create"] }]);
    expect(
      availableTools(
        modules,
        { todo: { read: false, write: false, delete: false } },
        ["todo"],
      ),
    ).toEqual([]);
  });

  it("升级读写不自动开启删除", () => {
    expect(
      changePermission(
        { read: true, write: false, delete: false },
        "write",
        true,
      ),
    ).toEqual({ read: true, write: true, delete: false });
  });

  it("降为只读会清除编辑和删除", () => {
    expect(
      changePermission(
        { read: true, write: true, delete: true },
        "write",
        false,
      ),
    ).toEqual({ read: true, write: false, delete: false });
  });

  it("取消读取会同时清除依赖的写入和删除权限", () => {
    expect(
      changePermission(
        { read: true, write: true, delete: true },
        "read",
        false,
      ),
    ).toEqual({ read: false, write: false, delete: false });
  });

  it("删除必须单独勾选且不能绕过读取写入前提", () => {
    expect(
      changePermission(
        { read: true, write: false, delete: false },
        "delete",
        true,
      ),
    ).toEqual({ read: true, write: false, delete: false });
    expect(
      changePermission(
        { read: true, write: true, delete: false },
        "delete",
        true,
      ),
    ).toEqual({ read: true, write: true, delete: true });
  });
});
