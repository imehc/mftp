import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import {
  Brain,
  Check,
  ChevronRight,
  Copy,
  Info,
  UserRound,
  Wrench,
} from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";

import type {
  AgentSessionMessage,
  SessionAgent,
  SessionRole,
} from "~/bindings";
import ScrollLoadTrigger from "~/components/ScrollLoadTrigger";
import { Button } from "~/components/ui/button";
import { useLiquidPageActive } from "~/components/workbench/LiquidPageScope";
import { copyPlainText } from "~/lib/clipboard";
import { describeError } from "~/lib/errors";

import { AgentIcon, agentName } from "./agents";
import { MessageText } from "./MessageText";
import { SessionImage } from "./SessionImage";

const roles = {
  user: msg({ message: "你", comment: "历史会话中的本机用户身份标签" }),
  assistant: msg({ message: "助手", comment: "历史会话中的 AI 回复身份标签" }),
  tool: msg`工具`,
  thinking: msg`思考`,
  system: msg`系统`,
} satisfies Record<SessionRole, ReturnType<typeof msg>>;

export function SessionConversation({
  messages,
  topInset = 0,
  matchIndex,
  search,
  agent,
  generation,
  sessionKey,
  expanded,
  hasMore,
  loadCursor,
  loadingMore,
  onLoadMore,
}: {
  messages: AgentSessionMessage[];
  topInset?: number;
  matchIndex: number | null;
  search: string;
  agent: SessionAgent;
  generation: string;
  sessionKey: string;
  expanded: boolean;
  hasMore: boolean;
  loadCursor: number;
  loadingMore: boolean;
  onLoadMore: () => Promise<void>;
}) {
  const { t, i18n } = useLingui();
  const liquid = useLiquidPageActive();
  const scroll = useRef<HTMLDivElement>(null);
  const jumped = useRef(false);
  const first = useRef(messages[0]?.index);
  const previousInset = useRef(topInset);
  const anchor = useRef<{ index: number; offset: number } | null>(null);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  async function copyMessage(index: number, text: string) {
    try {
      await copyPlainText(text);
      setCopiedIndex(index);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setCopiedIndex(null), 1500);
    } catch (error) {
      toast.error(describeError(error, t));
    }
  }

  // 统一使用滚动容器坐标，包含液态固定栏留白及正文包装层。
  function messageTop(element: HTMLElement) {
    const container = scroll.current;
    if (!container) return 0;
    return (
      element.getBoundingClientRect().top -
      container.getBoundingClientRect().top +
      container.scrollTop -
      container.clientTop
    );
  }

  // 正文按页加载并限制为 400 段，保留自然文档流，折叠不依赖缓存行高。
  useLayoutEffect(() => {
    if (
      (first.current !== messages[0]?.index ||
        previousInset.current !== topInset) &&
      anchor.current &&
      scroll.current
    ) {
      const element = scroll.current.querySelector<HTMLElement>(
        '[data-message-index="' + anchor.current.index + '"]',
      );
      if (element)
        scroll.current.scrollTop =
          messageTop(element) + anchor.current.offset - topInset;
    }
    first.current = messages[0]?.index;
    previousInset.current = topInset;
    if (!jumped.current && matchIndex !== null && scroll.current) {
      const target = scroll.current.querySelector<HTMLElement>(
        '[data-message-index="' + matchIndex + '"]',
      );
      if (target) {
        scroll.current.scrollTop = messageTop(target) - topInset;
        anchor.current = { index: matchIndex, offset: 0 };
        jumped.current = true;
      }
    }
  }, [messages, matchIndex, topInset]);

  const time = new Intl.DateTimeFormat(i18n.locale, {
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <div
      ref={scroll}
      data-agent-pane-scroller=""
      data-agent-conversation=""
      className="app-scroll-safe-end min-h-0 flex-1 overflow-auto overscroll-y-contain px-4 py-2"
      aria-label={t`对话记录`}
      onScroll={() => {
        const top = (scroll.current?.scrollTop ?? 0) + topInset;
        const nodes =
          scroll.current?.querySelectorAll<HTMLElement>(
            "[data-message-index]",
          ) ?? [];
        const element = [...nodes].find(
          (node) => messageTop(node) + node.offsetHeight > top,
        );
        if (element)
          anchor.current = {
            index: Number(element.dataset.messageIndex),
            offset: top - messageTop(element),
          };
      }}
    >
      <div className="relative mx-auto max-w-4xl">
        {messages.map((message) => {
          const folded =
            message.role === "tool" ||
            message.role === "thinking" ||
            message.role === "system";
          const Icon =
            message.role === "user"
              ? UserRound
              : message.role === "tool"
                ? Wrench
                : message.role === "thinking"
                  ? Brain
                  : Info;
          return (
            <article
              key={message.index}
              data-message-index={message.index}
              data-message-role={message.role}
              className="group/msg flex w-full items-start gap-2.5 py-2"
            >
              <div
                className={cn(
                  "mt-0.5 flex size-7 shrink-0 items-center justify-center overflow-hidden rounded-lg",
                  "agent-" + agent,
                  message.role === "assistant"
                    ? "bg-[color-mix(in_srgb,var(--agent-color)_10%,var(--card))]"
                    : message.role === "user"
                      ? "bg-primary/10 text-primary"
                      : "bg-muted text-muted-foreground",
                )}
              >
                {message.role === "assistant" ? (
                  <AgentIcon agent={agent} className="size-full" />
                ) : (
                  <Icon className="size-3.5" aria-hidden="true" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                {folded ? (
                  <details
                    data-agent-record=""
                    open={expanded || message.index === matchIndex}
                    className="group border-border/70 bg-muted/30 hover:bg-muted/45 rounded-lg border px-3 py-1.5 transition-colors"
                  >
                    <summary className="focus-visible:ring-ring flex cursor-pointer items-center gap-2 rounded-sm outline-none focus-visible:ring-2">
                      <ChevronRight className="text-muted-foreground size-3 shrink-0 group-open:rotate-90 motion-safe:transition-transform" />
                      <span className="shrink-0 text-xs font-medium">
                        {t(roles[message.role])}
                      </span>
                      <span className="text-muted-foreground min-w-0 flex-1 truncate font-mono text-[11px]">
                        {message.text.slice(0, 90)}
                      </span>
                    </summary>
                    <div className="border-border/50 mt-2 border-t pt-2">
                      <MessageText text={message.text} search={search} />
                    </div>
                  </details>
                ) : (
                  <div
                    className={cn(
                      "flex flex-col gap-1.5 rounded-xl px-3 py-2",
                      message.role === "user" && "bg-muted/50",
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-2 text-xs">
                      <span
                        className={cn(
                          "shrink-0 font-semibold",
                          "agent-" + agent,
                          message.role === "assistant" &&
                            "text-[var(--agent-ink)]",
                        )}
                      >
                        {message.role === "assistant"
                          ? agentName(agent)
                          : t(roles[message.role])}
                      </span>
                      {message.model ? (
                        <span
                          className="text-muted-foreground min-w-0 truncate font-mono text-[11px]"
                          title={message.model}
                        >
                          {message.model}
                        </span>
                      ) : null}
                      <div className="ml-auto flex shrink-0 items-center gap-1">
                        {message.timestamp !== null ? (
                          <time className="text-muted-foreground font-mono text-[11px] tabular-nums">
                            {time.format(message.timestamp)}
                          </time>
                        ) : null}
                        {message.text ? (
                          <Button
                            variant={liquid ? "outline" : "ghost"}
                            materialBackdrop={liquid ? "scene" : undefined}
                            size="icon-xs"
                            aria-label={t`复制`}
                            title={liquid ? undefined : t`复制`}
                            className="text-muted-foreground hover:text-foreground size-5 shrink-0 transition-opacity motion-reduce:transition-none md:opacity-0 md:group-focus-within/msg:opacity-100 md:group-hover/msg:opacity-100 pointer-coarse:opacity-100"
                            onClick={() =>
                              void copyMessage(message.index, message.text)
                            }
                          >
                            {copiedIndex === message.index ? (
                              <Check className="text-success size-3" />
                            ) : (
                              <Copy className="size-3" />
                            )}
                          </Button>
                        ) : null}
                      </div>
                    </div>
                    <MessageText text={message.text} search={search} />
                  </div>
                )}
                {!!message.images?.length && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {message.images.map((image) => (
                      <SessionImage
                        key={image.index}
                        image={image}
                        generation={generation}
                        sessionKey={sessionKey}
                        messageIndex={message.index}
                      />
                    ))}
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>
      <ScrollLoadTrigger
        enabled={hasMore && !loadingMore}
        cursor={loadCursor}
        onLoadMore={() => void onLoadMore()}
      />
    </div>
  );
}
