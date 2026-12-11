import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useStore } from "zustand";

import type {
  TodoItemInput,
  TodoNoteSaveInput,
  TodoPriority,
} from "~/bindings";
import { describeError } from "~/lib/errors";
import type { TodoItem } from "~/types";

import { createTodoController } from "../todo-controller";
import { startTodoLiveSync } from "../todo-live-sync";
import {
  ALL_TODO_CATEGORIES,
  ALL_TODO_PRIORITIES,
  groupTodoItems,
  matchesTodoQuery,
  TODO_PRIORITIES,
  type TodoPriorityFilter,
  type TodoView,
} from "../todo-utils";

/** 两端共用的待办状态与动作；布局不拥有 IPC 或异步资源。 */
export function useTodo() {
  const { t } = useLingui();
  const client = useQueryClient();
  const [controller] = useState(() => createTodoController(undefined, client));
  const state = useStore(controller.store);
  const { items } = state;
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState(ALL_TODO_CATEGORIES);
  const [priority, setPriority] =
    useState<TodoPriorityFilter>(ALL_TODO_PRIORITIES);
  const [view, setView] = useState<TodoView>("active");
  const [now, setNow] = useState(Date.now);
  useEffect(() => startTodoLiveSync(controller), [controller]);

  useEffect(() => {
    const refresh = () => setNow(Date.now());
    // 分钟边界刷新精确计划；从后台回来立即修正被系统暂停的计时器。
    const timer = window.setTimeout(
      refresh,
      60_000 - (Date.now() % 60_000) + 10,
    );
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [now]);

  const categories = [
    ...new Set(items.flatMap((item) => (item.category ? [item.category] : []))),
  ].sort((left, right) => left.localeCompare(right));
  const itemsByView = groupTodoItems(items, now, category, priority);
  const filteredItems = itemsByView[view].filter((item) =>
    matchesTodoQuery(item, query),
  );

  async function handleQuickCreate(raw: string) {
    let title = raw.trim();
    if (!title) return false;
    let priorityValue: TodoPriority | null = null;
    if (/(?:^|\s)!(?:高|high)(?=\s|$)/i.test(title)) {
      priorityValue = "high";
      title = title.replace(/(?:^|\s)!(?:高|high)(?=\s|$)/gi, " ").trim();
    } else if (/(?:^|\s)!(?:中|med|medium)(?=\s|$)/i.test(title)) {
      priorityValue = "medium";
      title = title.replace(/(?:^|\s)!(?:中|med|medium)(?=\s|$)/gi, " ").trim();
    } else if (/(?:^|\s)!(?:低|low)(?=\s|$)/i.test(title)) {
      priorityValue = "low";
      title = title.replace(/(?:^|\s)!(?:低|low)(?=\s|$)/gi, " ").trim();
    }
    let categoryValue: string | null =
      category !== ALL_TODO_CATEGORIES ? category : null;
    const tagMatch = title.match(/(?:^|\s)#([^\s#]+)/);
    if (tagMatch) {
      categoryValue = tagMatch[1];
      title = title.replace(tagMatch[0], " ").trim();
    }
    if (!title) return false;
    const input: TodoItemInput = {
      title,
      category: categoryValue,
      priority: priorityValue,
      completed: false,
    };
    const result = await controller.quickCreate(input);
    if (result?.ok) {
      setView("active");
      toast.success(
        t({ message: "已添加待办", comment: "待办速记创建成功的提示" }),
      );
      return true;
    }
    if (result)
      toast.error(t`保存待办失败`, {
        description: describeError(result.error, t),
      });
    return false;
  }

  async function handleSubmit(input: TodoNoteSaveInput) {
    const result = await controller.submit(input);
    if (result?.ok)
      toast.success(
        t({ message: "已保存", comment: "待办新增或编辑保存成功的提示" }),
      );
    else if (result)
      toast.error(t`保存待办失败`, {
        description: describeError(result.error, t),
      });
  }

  async function handleToggle(item: TodoItem) {
    const result = await controller.toggle(item);
    if (result && !result.ok)
      toast.error(t`更新待办失败`, {
        description: describeError(result.error, t),
      });
  }

  async function handleToggleAbandon(item: TodoItem) {
    const result = await controller.abandon(item);
    if (result && !result.ok)
      toast.error(t`更新待办失败`, {
        description: describeError(result.error, t),
      });
  }

  async function handleDelete() {
    const result = await controller.remove();
    if (result?.ok)
      toast.success(t({ message: "已删除", comment: "待办删除成功的提示" }));
  }

  return {
    ...state,
    retry: controller.load,
    edit: controller.edit,
    setDialogOpen: controller.setDialogOpen,
    setDeleting: controller.setDeleting,
    query,
    setQuery,
    category,
    setCategory,
    priority,
    setPriority,
    priorities: TODO_PRIORITIES,
    view,
    setView,
    categories,
    itemsByView,
    filteredItems,
    handleQuickCreate,
    handleSubmit,
    handleToggle,
    handleToggleAbandon,
    handleDelete,
  };
}
