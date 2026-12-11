import { search } from "@codemirror/search";
import { Prec } from "@codemirror/state";
import { Plural, Trans, useLingui } from "@lingui/react/macro";
import CodeMirror, {
  EditorView,
  type ReactCodeMirrorRef,
} from "@uiw/react-codemirror";
import { useRef } from "react";
import { toast } from "sonner";

import { CopyButton } from "~/components/CopyButton";
import { ToolPageHeader } from "~/components/ToolPageHeader";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { describeError } from "~/lib/errors";

import { FormatterActions } from "./FormatterActions";
import { formatterLanguages } from "./languages";
import { useFormatter } from "./use-formatter";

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
  "@media (pointer: coarse)": {
    ".cm-search .cm-button, .cm-search .cm-textfield, .cm-search label, .cm-search button[name=close]":
      { minHeight: "max(2.75rem, 44px)" },
    ".cm-search button[name=close]": { minWidth: "max(2.75rem, 44px)" },
  },
});
// 显式保留搜索扩展，避免受控内容变化触发重新配置时移除动态添加的搜索面板。
const editorSearch = search();

/** 格式化（全画布 IDE 编辑器布局）：满宽满高编辑器 + 顶部轻量工具带 + 底部状态条。 */
export default function FormatterTool() {
  const { t } = useLingui();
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
      />

      <div className="border-border/80 bg-canvas/45 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5 md:px-4">
        <div className="flex flex-wrap items-center gap-2.5">
          {formatterLanguages.length > 1 ? (
            <Select
              value={c.languageId}
              onValueChange={(next) => {
                if (next === "json") c.setLanguageId(next);
              }}
            >
              <SelectTrigger
                id="formatter-language"
                size="sm"
                className="text-xs"
                aria-label={t`选择语言`}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {formatterLanguages.map((l) => (
                    <SelectItem key={l.id} value={l.id}>
                      {l.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          ) : (
            <span className="bg-muted/75 text-muted-foreground inline-flex h-7 items-center rounded-md px-2 font-mono text-xs font-medium">
              {languageLabel}
            </span>
          )}
          <div className="flex items-center gap-1.5">
            <label
              htmlFor="formatter-indent"
              className="text-muted-foreground text-xs whitespace-nowrap"
            >
              <Trans>缩进</Trans>
            </label>
            <Select
              value={c.indent}
              onValueChange={(next) => {
                if (next === "2" || next === "4" || next === "tab")
                  c.setIndent(next);
              }}
            >
              <SelectTrigger
                id="formatter-indent"
                size="sm"
                className="text-xs"
                aria-label={t`选择缩进`}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="2">
                    <Plural value={{ spaces: 2 }} one="# 空格" other="# 空格" />
                  </SelectItem>
                  <SelectItem value="4">
                    <Plural value={{ spaces: 4 }} one="# 空格" other="# 空格" />
                  </SelectItem>
                  <SelectItem value="tab">Tab</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
        </div>

        <CopyButton
          variant="soft"
          size="xs"
          value={c.value}
          disabled={!c.value}
          showLabel
          onError={(error) => toast.error(describeError(error))}
        />
      </div>

      <div className="min-h-0 flex-1 overflow-hidden">
        <CodeMirror
          ref={editorRef}
          value={c.value}
          onChange={c.setValue}
          extensions={[
            ...c.extensions,
            Prec.highest(editorLayout),
            editorSearch,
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

      <footer className="border-border/80 bg-canvas/55 flex min-h-7 shrink-0 items-center justify-between gap-3 border-t px-3 py-1 text-xs md:px-4">
        <p
          role={c.isDocValid ? "status" : "alert"}
          className={`min-w-0 truncate ${c.isDocValid ? "text-muted-foreground" : "text-destructive"}`}
        >
          {c.status}
        </p>
        <span className="text-muted-foreground shrink-0 tabular-nums">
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
      </footer>
    </main>
  );
}
