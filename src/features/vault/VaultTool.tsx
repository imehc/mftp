import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { ArrowUpDown, KeyRound, Plus, Search } from "lucide-react";
import { useState } from "react";

import { ToolPageHeader } from "~/components/ToolPageHeader";
import { Alert, AlertDescription } from "~/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { SplitWorkbench, StateView } from "~/components/workbench";
import { describeError } from "~/lib/errors";
import { useDesktopLayout } from "~/lib/use-desktop-layout";
import type { VaultEntry, VaultEntryInput } from "~/types";

import { useVault } from "./use-vault";
import { ALL_CATEGORIES } from "./vault-utils";
import VaultInspector from "./VaultInspector";
import VaultMasterList from "./VaultMasterList";

/**
 * 密码本（主从分栏工作台）：
 * 桌面端左栏高密度账号列表 + 右栏详情/原位编辑；移动端列表与详情自然切换。
 */
export default function VaultTool() {
  const { t } = useLingui();
  const desktop = useDesktopLayout();
  const c = useVault();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [inspectorMode, setInspectorMode] = useState<
    "view" | "edit" | "create"
  >("view");
  const [mobileDetail, setMobileDetail] = useState(false);

  const hasFilters =
    c.search.trim().length > 0 || c.category !== ALL_CATEGORIES;

  const activeEntry =
    c.filtered.find((item) => item.id === selectedId) ??
    (desktop ? (c.filtered[0] ?? null) : null);

  function clearFilters() {
    c.setSearch("");
    c.setCategory(ALL_CATEGORIES);
    c.setSorting(false);
  }

  function startCreate() {
    c.setSorting(false);
    c.edit(null);
    setInspectorMode("create");
    setMobileDetail(true);
  }

  function startEdit(entry: VaultEntry) {
    setSelectedId(entry.id);
    c.edit(entry);
    setInspectorMode("edit");
    setMobileDetail(true);
  }

  async function handleSubmit(input: VaultEntryInput) {
    const saved = await c.submit(input);
    if (saved) {
      setSelectedId(saved.id);
      setInspectorMode("view");
    }
  }

  return (
    <main
      data-bottom-inset="scroll"
      className="ui-density-adaptive bg-background text-foreground flex h-full min-h-0 flex-col overflow-hidden"
    >
      <ToolPageHeader
        title={<Trans>密码本</Trans>}
        trailing={
          c.sorting ? (
            <Button
              variant="soft"
              size="sm"
              disabled={c.busy}
              onClick={() => c.setSorting(false)}
            >
              <Trans>完成排序</Trans>
            </Button>
          ) : (
            <Button
              variant={desktop ? "soft" : "ghost"}
              size={desktop ? "sm" : "icon-sm"}
              aria-label={t`新建账号`}
              title={t`新建账号`}
              disabled={c.busy || c.loading || !!c.error}
              onClick={startCreate}
            >
              <Plus data-icon={desktop ? "inline-start" : undefined} />
              {desktop ? <Trans>新建账号</Trans> : null}
            </Button>
          )
        }
      />

      {c.error ? (
        <div className="border-border shrink-0 border-b px-3 py-2 md:px-4">
          <Alert variant="destructive">
            <AlertDescription className="flex items-center justify-between gap-3">
              <span>{describeError(c.error, t)}</span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void c.reload()}
                disabled={c.loading}
              >
                <Trans>重试</Trans>
              </Button>
            </AlertDescription>
          </Alert>
        </div>
      ) : null}

      <SplitWorkbench
        masterWidth="md"
        mobileView={mobileDetail ? "detail" : "master"}
        master={
          <>
            <div className="border-border/70 flex shrink-0 flex-col gap-2 border-b p-2.5">
              <div className="flex items-center gap-1.5">
                <div className="relative min-w-0 flex-1">
                  <Search
                    aria-hidden
                    className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2"
                  />
                  <Input
                    type="search"
                    value={c.search}
                    onChange={(e) => {
                      c.setSearch(e.target.value);
                      c.setSorting(false);
                    }}
                    placeholder={t`搜索标题、账号、网址`}
                    aria-label={t`搜索`}
                    className="h-8 pl-8 text-xs"
                  />
                </div>
                <Button
                  variant={c.sorting ? "soft" : "ghost"}
                  size="icon-sm"
                  disabled={c.busy || c.loading || c.entries.length < 2}
                  aria-label={t`调整顺序`}
                  title={t`调整顺序`}
                  onClick={() => {
                    if (!c.sorting) {
                      c.setSearch("");
                      c.setCategory(ALL_CATEGORIES);
                    }
                    c.setSorting(!c.sorting);
                  }}
                >
                  <ArrowUpDown />
                </Button>
              </div>
              {c.categories.length > 0 ? (
                <div className="flex gap-1 overflow-x-auto pb-0.5">
                  {[ALL_CATEGORIES, ...c.categories].map((cat) => {
                    const active = c.category === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => {
                          c.setCategory(cat);
                          c.setSorting(false);
                        }}
                        className={cn(
                          "shrink-0 cursor-pointer rounded-md px-2 py-0.5 text-xs transition-colors",
                          active
                            ? "bg-accent-soft text-primary font-medium"
                            : "text-muted-foreground hover:bg-accent hover:text-foreground",
                        )}
                      >
                        {cat === ALL_CATEGORIES ? <Trans>全部</Trans> : cat}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>

            {c.loading && c.entries.length === 0 ? (
              <StateView kind="loading" title={<Trans>正在加载账号…</Trans>} />
            ) : c.filtered.length > 0 ? (
              <VaultMasterList
                entries={c.filtered}
                selectedId={activeEntry?.id ?? null}
                sortable={c.canSort}
                onSelect={(id) => {
                  setSelectedId(id);
                  setInspectorMode("view");
                  setMobileDetail(true);
                }}
                onReorder={c.reorder}
              />
            ) : (
              <StateView
                kind="empty"
                className="flex-1"
                icon={<KeyRound className="size-4" />}
                title={
                  c.entries.length ? (
                    <Trans>无匹配结果</Trans>
                  ) : (
                    <Trans>暂无账号</Trans>
                  )
                }
                description={
                  c.entries.length ? (
                    <Trans>调整搜索内容或分类后重试</Trans>
                  ) : (
                    <Trans>安全整理常用登录账号、网址与密码</Trans>
                  )
                }
                action={
                  hasFilters ? (
                    <Button variant="soft" size="sm" onClick={clearFilters}>
                      <Trans>清除筛选</Trans>
                    </Button>
                  ) : c.entries.length === 0 ? (
                    <Button variant="soft" size="sm" onClick={startCreate}>
                      <Plus data-icon="inline-start" />
                      <Trans>新建账号</Trans>
                    </Button>
                  ) : undefined
                }
              />
            )}
          </>
        }
        detail={
          <VaultInspector
            entry={activeEntry}
            mode={inspectorMode}
            categories={c.categories}
            busy={c.busy}
            showBack={!desktop}
            onBack={() => {
              setInspectorMode("view");
              setMobileDetail(false);
            }}
            onStartCreate={startCreate}
            onStartEdit={startEdit}
            onCancelEdit={() => {
              setInspectorMode("view");
              if (!desktop && !activeEntry) setMobileDetail(false);
            }}
            onSubmit={handleSubmit}
            onDelete={(target) => c.setDeleting(target)}
          />
        }
      />

      <AlertDialog
        open={!!c.deleting}
        onOpenChange={(open) => {
          if (!open && !c.busy) c.setDeleting(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <Trans>删除该账号？</Trans>
            </AlertDialogTitle>
            <AlertDialogDescription>{c.deleting?.title}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={c.busy}>
              <Trans>取消</Trans>
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={c.busy}
              onClick={(event) => {
                event.preventDefault();
                void c.remove();
              }}
            >
              <Trans>删除</Trans>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  );
}
