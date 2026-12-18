import { search } from "@codemirror/search";
import { Prec } from "@codemirror/state";
import { Plural, Trans, useLingui } from "@lingui/react/macro";
import CodeMirror, {
  EditorView,
  type ReactCodeMirrorRef,
} from "@uiw/react-codemirror";
import { cn } from "cn";
import { Crosshair } from "lucide-react";
import { useRef } from "react";

import { ToolPageHeader } from "~/components/ToolPageHeader";
import { Button } from "~/components/ui/button";
import { InlineErrorBanner } from "~/components/workbench";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import { FormatterActions } from "./FormatterActions";
import { formatterLanguages } from "./languages";
import { type IndentId, useFormatter } from "./use-formatter";

// 编辑器文字随根级显示比例变化；内容保留自身滚动与光标定位，不做 transform 缩放。
const editorLayout = EditorView.theme({
  "&": {
    fontSize: "0.875rem",
    backgroundColor: "var(--background)",
    color: "var(--foreground)",
  },
  ".cm-scroller": { fontFamily: "var(--font-mono)", overflow: "auto" },
  ".cm-gutters": {
    backgroundColor: "var(--canvas)",
    color: "var(--muted-foreground)",
    borderRight: "1px solid var(--border)",
  },
  ".cm-activeLine, .cm-activeLineGutter": { backgroundColor: "var(--accent)" },
  ".cm-panels": {
    backgroundColor: "var(--canvas)",
    color: "var(--foreground)",
  },
  ".cm-search": { padding: "0.5rem 3rem 0.5rem 0.5rem", fontSize: "0.75rem" },
  ".cm-search .cm-button, .cm-search .cm-textfield": {
    minHeight: "2rem",
    maxWidth: "100%",
    border: "1px solid var(--border)",
    borderRadius: "var(--radius-sm)",
    background: "var(--background)",
    color: "var(--foreground)",
    padding: "0.25rem 0.5rem",
    font: "inherit",
  },
  ".cm-search label": {
    display: "inline-flex",
    alignItems: "center",
    gap: "0.25rem",
  },
  ".cm-search label input": {
    width: "1rem",
    height: "1rem",
    accentColor: "var(--primary)",
  },
  ".cm-search button[name=close]": {
    top: "0.25rem",
    right: "0.25rem",
    minWidth: "2rem",
    minHeight: "2rem",
    fontSize: "1.25rem",
  },
  "@media (width < 48rem), (pointer: coarse)": {
    "&": { fontSize: "1rem" },
    ".cm-panels": { maxHeight: "42dvh", overflowY: "auto" },
    ".cm-search": {
      padding: "0.5rem 3.5rem 0.5rem 0.5rem",
      fontSize: "1rem",
    },
    ".cm-search .cm-button, .cm-search .cm-textfield, .cm-search label, .cm-search button[name=close]":
      { minHeight: "max(2.75rem, 44px)" },
    ".cm-search button[name=close]": { minWidth: "max(2.75rem, 44px)" },
  },
});
// 显式保留搜索扩展，避免受控内容变化触发重新配置时移除动态添加的搜索面板。
const editorSearch = search();

const INDENT_OPTIONS: ReadonlyArray<{ id: IndentId; spaces?: number }> = [
  { id: "2", spaces: 2 },
  { id: "4", spaces: 4 },
  { id: "tab" },
];

/**
 * 格式化（全画布 IDE 编辑器布局）：
 * 唯一融合顶栏承载高频直操作，取消第二层工具横带，将缩进切换融入底部状态栏，
 * 语法错误时按需展示带一键定位的 InlineErrorBanner。
 */
export default function FormatterTool() {
  const { t } = useLingui();
  const desktop = useDesktopLayout();
  const editorRef = useRef<ReactCodeMirrorRef>(null);
  const c = useFormatter(editorRef);
  const languageLabel = c.language.label;

  return (
    <main
      data-bottom-inset="scroll"
      className="ui-density-adaptive bg-background text-foreground flex h-full min-h-0 flex-col overflow-hidden"
    >
      <ToolPageHeader
        title={<Trans>格式化</Trans>}
        trailing={<FormatterActions controller={c} />}
      >
        {formatterLanguages.length === 1 ? (
          <span className="bg-muted/75 text-muted-foreground ml-1 inline-flex h-5 items-center rounded px-1.5 font-mono text-[11px] font-medium">
            {languageLabel}
          </span>
        ) : null}
      </ToolPageHeader>

      {c.errorMessage ? (
        <div className="border-border/70 shrink-0 border-b px-3 py-2 md:px-4">
          <InlineErrorBanner
            action={
              c.errorLocation ? (
                <Button variant="outline" size="xs" onClick={c.jumpToError}>
                  <Crosshair data-icon="inline-start" />
                  <Trans>定位错误</Trans>
                </Button>
              ) : undefined
            }
          >
            {c.errorMessage}
          </InlineErrorBanner>
        </div>
      ) : null}

      <div className="min-h-0 flex-1 overflow-hidden">
        <CodeMirror
          ref={editorRef}
          value={c.value}
          onChange={c.setValue}
          extensions={[
            ...c.extensions,
            Prec.highest(editorLayout),
            editorSearch,
            ...(desktop ? [] : [EditorView.lineWrapping]),
            EditorView.contentAttributes.of({
              "aria-label": t`格式化内容编辑器`,
            }),
          ]}
          theme={c.resolvedTheme === "dark" ? "dark" : "light"}
          height="100%"
          style={{ height: "100%" }}
          placeholder={t`粘贴或输入 ${languageLabel} 内容`}
          aria-label={t`格式化内容编辑器`}
          basicSetup={c.basicSetup}
        />
      </div>

      {/* IDE 风格底部状态栏：左实时语法状态，右行列计数 + 紧凑缩进微切换。 */}
      <footer className="border-border/80 bg-canvas/55 flex min-h-8 shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-1.5 border-t px-3 pt-1.5 pb-[max(0.5rem,var(--safe-bottom,0px))] text-[11px] md:px-4 md:pt-1 md:pb-1">
        <div
          className={cn(
            "flex min-w-0 items-center gap-1.5",
            c.errorMessage && "hidden md:flex",
          )}
        >
          {c.status ? (
            <span
              aria-hidden
              className={cn(
                "size-1.5 shrink-0 rounded-full",
                c.isDocValid ? "bg-success" : "bg-destructive",
              )}
            />
          ) : null}
          <p
            role={c.isDocValid ? "status" : "alert"}
            className={cn(
              "min-w-0 truncate",
              c.isDocValid ? "text-muted-foreground" : "text-destructive",
            )}
          >
            {c.status ?? <Trans>粘贴或输入 {languageLabel} 内容</Trans>}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-3">
          <span className="text-muted-foreground font-mono tabular-nums">
            <Plural
              value={{ lineCount: c.value ? c.value.split("\n").length : 0 }}
              one="# 行"
              other="# 行"
            />{" "}
            ·{" "}
            <Plural
              value={{ characterCount: c.value.length }}
              one="# 个字符"
              other="# 个字符"
            />
          </span>

          <div
            role="group"
            aria-label={t`选择缩进`}
            className="border-border/70 flex items-center gap-0.5 border-l pl-2.5"
          >
            {INDENT_OPTIONS.map((option) => {
              const active = c.indent === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => c.setIndent(option.id)}
                  className={cn(
                    "focus-visible:ring-ring/50 min-h-9 cursor-pointer rounded-md px-2.5 py-1 font-mono text-xs transition-colors outline-none [-webkit-tap-highlight-color:transparent] focus-visible:ring-2 md:min-h-0 md:rounded md:px-1.5 md:py-0.5 md:text-[11px]",
                    active
                      ? "bg-accent-soft text-primary font-medium"
                      : "text-muted-foreground hover:bg-accent hover:text-foreground",
                  )}
                >
                  {option.spaces ? (
                    <Plural
                      value={{ spaces: option.spaces }}
                      one="# 空格"
                      other="# 空格"
                    />
                  ) : (
                    "Tab"
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </footer>
    </main>
  );
}
