import "./formatter-material.css";

import { Prec } from "@codemirror/state";
import { Plural, Trans, useLingui } from "@lingui/react/macro";
import CodeMirror, {
  EditorView,
  type ReactCodeMirrorRef,
} from "@uiw/react-codemirror";
import { cn } from "cn";
import { Crosshair } from "lucide-react";
import { useRef } from "react";

import { Button } from "~/components/ui/button";
import { InlineErrorBanner, SurfacePanel } from "~/components/workbench";
import { withLiquidPage } from "~/components/workbench/LiquidPageScope";
import { MaterialPaintBoundary } from "~/components/workbench/MaterialPaintBoundary";
import { isDesktopPlatform } from "~/lib/platform";
import { useDesktopLayout } from "~/lib/use-desktop-layout";
import { useSettingsStore } from "~/store/settings";

import { FormatterActions, FormatterIndent } from "./FormatterActions";
import { useFormatterSearch } from "./FormatterSearch";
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
  "@media (width < 48rem), (pointer: coarse)": {
    "&": { fontSize: "1rem" },
    ".cm-panels": { maxHeight: "42dvh", overflowY: "auto" },
    ".cm-search": {
      padding: "0.5rem 3.5rem 0.5rem 0.5rem",
      fontSize: "1rem",
    },
    ".cm-search .cm-button, .cm-search .cm-textfield, .cm-search label, .cm-search button[name=close]":
      { minHeight: "2.75rem" },
    ".cm-search button[name=close]": { minWidth: "2.75rem" },
  },
});

/** 材质切换只替换周边控件，保留编辑实例、选区和撤销栈。 */
function FormatterTool() {
  const { t } = useLingui();
  const desktop = useDesktopLayout();
  const material = useSettingsStore((state) => state.material);
  const desktopPlatform = isDesktopPlatform();
  const liquid = desktopPlatform && material === "liquid";
  const editorRef = useRef<ReactCodeMirrorRef>(null);
  const c = useFormatter(editorRef);
  const editorSearch = useFormatterSearch(editorRef, liquid);
  const languageLabel = c.language.label;
  const stats = (
    <span
      data-formatter-stats={liquid ? "" : undefined}
      className="text-muted-foreground font-mono tabular-nums"
    >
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
  );

  const workspace = (
    <main
      data-formatter-page={liquid ? "" : undefined}
      data-material-paint-region={liquid ? "" : undefined}
      data-bottom-inset="scroll"
      className={cn(
        "ui-density-adaptive text-foreground flex h-full min-h-0 flex-col overflow-hidden",
        !liquid && "bg-background",
      )}
    >
      <FormatterActions controller={c} liquid={liquid} />

      {c.errorMessage ? (
        <div
          className={
            liquid
              ? "shrink-0 px-(--formatter-page-gutter) pb-(--formatter-toolbar-space)"
              : "border-border/70 shrink-0 border-b px-3 py-2 md:px-4"
          }
        >
          <InlineErrorBanner
            action={
              c.errorLocation ? (
                <Button variant="outline" size="xs" onClick={c.jumpToError}>
                  {desktop ? <Crosshair data-icon="inline-start" /> : null}
                  <Trans>定位错误</Trans>
                </Button>
              ) : undefined
            }
          >
            {c.errorMessage}
          </InlineErrorBanner>
        </div>
      ) : null}

      <SurfacePanel
        variant={liquid ? "inset" : "plain"}
        className="min-h-0 flex-1 overflow-hidden p-0"
      >
        <CodeMirror
          ref={editorRef}
          value={c.value}
          onChange={c.setValue}
          extensions={[
            ...c.extensions,
            Prec.highest(editorLayout),
            editorSearch.extension,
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
        {editorSearch.content}
        {liquid && c.value ? stats : null}
      </SurfacePanel>

      <footer
        className={
          liquid
            ? "flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 px-(--formatter-page-gutter) pt-(--formatter-toolbar-space) pb-(--formatter-page-gutter) text-xs"
            : "border-border/80 bg-canvas/55 flex min-h-8 shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-1.5 border-t px-3 pt-1.5 pb-[max(0.5rem,var(--safe-bottom,0px))] text-[11px] md:px-4 md:pt-1 md:pb-1"
        }
      >
        <div
          className={cn(
            "flex min-w-0 items-center gap-1.5",
            !liquid && (c.errorMessage || !c.status) && "hidden md:flex",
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
            role={liquid || c.isDocValid ? "status" : "alert"}
            className={cn(
              "min-w-0 truncate",
              c.isDocValid ? "text-muted-foreground" : "text-destructive",
            )}
          >
            {liquid
              ? (c.isDocValid && c.status) || languageLabel
              : (c.status ?? <Trans>粘贴或输入 {languageLabel} 内容</Trans>)}
          </p>
        </div>

        <div
          className={
            liquid
              ? "flex min-w-0 flex-1 items-center justify-end gap-3"
              : "flex shrink-0 items-center gap-3"
          }
        >
          {!liquid && stats}

          {liquid && !desktop ? null : (
            <FormatterIndent controller={c} liquid={liquid} />
          )}
        </div>
      </footer>
    </main>
  );

  if (!desktopPlatform) return workspace;
  return (
    <MaterialPaintBoundary
      generation="formatter"
      regionSelector="[data-material-paint-region]"
      shellSelector="[data-formatter-page]"
    >
      {workspace}
    </MaterialPaintBoundary>
  );
}

export default withLiquidPage(FormatterTool);
