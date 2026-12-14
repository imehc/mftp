import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { ArrowRight, History, Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "~/components/ui/input-group";

import { useMusicViewStore } from "../view-state";
import { extractBilibiliVideoId } from "./bilibili-link";

export default function MusicSearch({
  value,
  change,
  submit,
  className,
}: {
  value: string;
  change: (value: string) => void;
  submit: (keyword: string) => void;
  className?: string;
}) {
  const { t } = useLingui();
  const formRef = useRef<HTMLFormElement>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const recentKeywords = useMusicViewStore((state) => state.recentKeywords);
  const addRecentKeyword = useMusicViewStore((state) => state.addRecentKeyword);
  const removeRecentKeyword = useMusicViewStore(
    (state) => state.removeRecentKeyword,
  );
  const clearRecentKeywords = useMusicViewStore(
    (state) => state.clearRecentKeywords,
  );
  const detectedBv = value.trim() ? extractBilibiliVideoId(value) : null;

  useEffect(() => {
    if (!historyOpen) return;

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && !formRef.current?.contains(target)) {
        setHistoryOpen(false);
      }
    };

    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [historyOpen]);

  function commit(raw: string) {
    const trimmed = raw.trim();
    setHistoryOpen(false);
    if (trimmed && !extractBilibiliVideoId(trimmed)) {
      addRecentKeyword(trimmed);
    }
    submit(trimmed);
  }

  return (
    <form
      ref={formRef}
      role="search"
      className={cn("relative min-w-0 flex-1", className)}
      onSubmit={(event) => {
        event.preventDefault();
        commit(value);
      }}
      onBlur={(event) => {
        // WKWebView 点击按钮时 relatedTarget 为 null；仅键盘 Tab 移出表单时自动收起，
        // 指针点外部由 document pointerdown 处理，避免 click 之前卸载历史列表。
        if (
          event.relatedTarget &&
          !event.currentTarget.contains(event.relatedTarget)
        ) {
          setHistoryOpen(false);
        }
      }}
    >
      <InputGroup className="border-border/80 bg-muted/35 h-8">
        <InputGroupAddon>
          <Search aria-hidden className="size-3.5" />
        </InputGroupAddon>
        <InputGroupInput
          value={value}
          maxLength={300}
          onFocus={() => {
            if (recentKeywords.length > 0 && !value.trim()) {
              setHistoryOpen(true);
            }
          }}
          onChange={(event) => {
            const next = event.target.value;
            change(next);
            setHistoryOpen(!next.trim() && recentKeywords.length > 0);
            if (!next) submit("");
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              setHistoryOpen(false);
              if (value) {
                change("");
                submit("");
              }
            }
          }}
          placeholder={t({
            message: "搜索歌曲或粘贴 B站链接 / BV号",
            comment: "音乐搜索框提示，同时支持粘贴 B站视频链接或 BV号直达分集",
          })}
          aria-label={t({ message: "搜索歌曲" })}
          className="text-base md:text-xs"
        />
        <InputGroupAddon align="inline-end">
          {detectedBv ? (
            <span className="bg-accent-soft text-primary rounded px-1.5 py-0.5 font-mono text-[10px] leading-none font-medium">
              BV
            </span>
          ) : null}
          {value ? (
            <InputGroupButton
              size="icon-xs"
              aria-label={t({ message: "清除搜索" })}
              onClick={() => {
                change("");
                submit("");
                setHistoryOpen(false);
              }}
            >
              <X className="size-3.5" />
            </InputGroupButton>
          ) : null}
          <InputGroupButton
            type="submit"
            size="icon-xs"
            disabled={!value.trim()}
            aria-label={t({ message: "搜索" })}
          >
            <ArrowRight className="size-3.5" />
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>

      {historyOpen && recentKeywords.length > 0 ? (
        <div
          onMouseDown={(event) => event.preventDefault()}
          className="border-border bg-popover absolute inset-x-0 top-full z-30 mt-1 rounded-lg border p-1 shadow-md"
        >
          <div className="text-muted-foreground flex items-center justify-between px-2 py-1 text-[11px]">
            <span className="flex items-center gap-1">
              <History className="size-3" aria-hidden />
              <Trans>搜索历史</Trans>
            </span>
            <button
              type="button"
              className="hover:text-foreground cursor-pointer"
              onClick={() => {
                clearRecentKeywords();
                setHistoryOpen(false);
              }}
            >
              <Trans>清空</Trans>
            </button>
          </div>
          {recentKeywords.map((name) => (
            <div key={name} className="flex items-center gap-0.5">
              <button
                type="button"
                className="hover:bg-accent min-w-0 flex-1 cursor-pointer truncate rounded-sm px-2 py-1.5 text-left text-xs"
                onClick={() => {
                  change(name);
                  commit(name);
                }}
              >
                {name}
              </button>
              <button
                type="button"
                aria-label={t`删除 ${name}`}
                className="text-muted-foreground hover:text-foreground shrink-0 cursor-pointer rounded-sm p-1"
                onClick={() => removeRecentKeyword(name)}
              >
                <X className="size-3" />
              </button>
            </div>
          ))}
        </div>
      ) : null}
    </form>
  );
}
