import { useLingui } from "@lingui/react/macro";
import { Folder } from "lucide-react";
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";

export interface PathBreadcrumbItem {
  name: string;
  path: string;
}

/**
 * 根据真实测量的容器宽度与各段像素宽度，计算需要折叠进 `…` 的前段目录数量。
 *
 * - 空间足够容纳全部目录时返回 0（绝不提前出现省略号）；
 * - 空间不足时保留根目录 `/`、`…/` 及尽可能多的末尾目录（至少保留当前目录）；
 * - 若只隐藏 1 级且该级本身不宽于省略号占位，则不折叠以免徒增省略号。
 */
export function computeBreadcrumbHiddenCount({
  containerWidth,
  rootWidth,
  ellipsisWidth,
  separatorWidth,
  segmentWidths,
}: {
  containerWidth: number;
  rootWidth: number;
  ellipsisWidth: number;
  separatorWidth: number;
  segmentWidths: number[];
}): number {
  const count = segmentWidths.length;
  if (count <= 1 || containerWidth <= 0) return 0;

  const fullWidth =
    rootWidth +
    segmentWidths.reduce((sum, width) => sum + width, 0) +
    (count - 1) * separatorWidth;

  if (fullWidth <= containerWidth) return 0;

  // 至少保留当前目录（最后一项），再从后往前贪心装入尽可能多的上级目录。
  let visibleCount = 1;
  let remaining =
    containerWidth - rootWidth - ellipsisWidth - segmentWidths[count - 1];

  for (let index = count - 2; index >= 0; index -= 1) {
    const needed = separatorWidth + segmentWidths[index];
    if (needed <= remaining) {
      remaining -= needed;
      visibleCount += 1;
    } else {
      break;
    }
  }

  const hiddenCount = count - visibleCount;
  if (hiddenCount === 1 && segmentWidths[0] + separatorWidth <= ellipsisWidth) {
    return 0;
  }
  return hiddenCount;
}

export default function SftpPathBreadcrumb({
  cwd,
  loading,
  onNavigate,
  onStartEdit,
}: {
  cwd: string;
  loading: boolean;
  onNavigate?: (path: string) => void;
  onStartEdit: () => void;
}) {
  const { t } = useLingui();
  const containerRef = useRef<HTMLElement | null>(null);
  const measureRef = useRef<HTMLDivElement | null>(null);
  const [hiddenCount, setHiddenCount] = useState(0);

  const segments = cwd.split("/").filter(Boolean);
  const pathItems: PathBreadcrumbItem[] = segments.map((name, index) => ({
    name,
    path: `/${segments.slice(0, index + 1).join("/")}`,
  }));

  function recalculate() {
    const container = containerRef.current;
    const measure = measureRef.current;
    if (!container || !measure) return;

    const containerWidth = container.clientWidth;
    if (containerWidth <= 0) {
      setHiddenCount(0);
      return;
    }

    const rootEl = measure.querySelector<HTMLElement>("[data-measure-root]");
    const ellipsisEl = measure.querySelector<HTMLElement>(
      "[data-measure-ellipsis]",
    );
    const sepEl = measure.querySelector<HTMLElement>("[data-measure-sep]");
    const segEls = Array.from(
      measure.querySelectorAll<HTMLElement>("[data-measure-seg]"),
    );

    const rootWidth = rootEl?.getBoundingClientRect().width ?? 0;
    const ellipsisWidth = ellipsisEl?.getBoundingClientRect().width ?? 0;
    const separatorWidth = sepEl?.getBoundingClientRect().width ?? 0;
    const segmentWidths = segEls.map((el) => el.getBoundingClientRect().width);

    if (segmentWidths.length !== pathItems.length) return;

    const next = computeBreadcrumbHiddenCount({
      containerWidth,
      rootWidth,
      ellipsisWidth,
      separatorWidth,
      segmentWidths,
    });
    setHiddenCount((current) => (current === next ? current : next));
  }

  const runRecalculate = useEffectEvent(recalculate);

  useLayoutEffect(() => {
    runRecalculate();
  }, [cwd]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      runRecalculate();
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  const clampedHidden = Math.min(
    hiddenCount,
    Math.max(0, pathItems.length - 1),
  );
  const hiddenItems = pathItems.slice(0, clampedHidden);
  const visibleItems = pathItems.slice(clampedHidden);

  return (
    <nav
      ref={containerRef}
      aria-label={t`当前路径`}
      title={cwd}
      className="relative flex min-w-0 flex-1 items-center overflow-hidden text-xs"
      onDoubleClick={onStartEdit}
    >
      {/* 隐藏测量层：与真实面包屑共享完全一致的字体与间距，确保按实际可用宽度精确折叠。 */}
      <div
        ref={measureRef}
        aria-hidden="true"
        className="pointer-events-none invisible absolute top-0 left-0 flex items-center whitespace-nowrap"
      >
        <span data-measure-root className="px-1 py-0.5 font-mono">
          /
        </span>
        <span
          data-measure-ellipsis
          className="inline-flex items-center font-mono"
        >
          <span className="px-1 py-0.5">…</span>
          <span className="text-[11px]">/</span>
        </span>
        <span data-measure-sep className="font-mono text-[11px]">
          /
        </span>
        {pathItems.map((item, index) => (
          <span
            key={item.path}
            data-measure-seg
            className={
              index === pathItems.length - 1
                ? "max-w-44 truncate px-1 py-0.5 font-medium"
                : "max-w-36 truncate px-1 py-0.5"
            }
          >
            {item.name}
          </span>
        ))}
      </div>

      <button
        type="button"
        onClick={() => onNavigate?.("/")}
        disabled={loading || cwd === "/" || !onNavigate}
        title="/"
        className="text-muted-foreground hover:bg-accent hover:text-foreground shrink-0 cursor-pointer rounded px-1 py-0.5 font-mono transition-colors disabled:pointer-events-none"
      >
        /
      </button>

      {hiddenItems.length > 0 ? (
        <>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                disabled={loading || !onNavigate}
                aria-label={t`展开上级目录`}
                title={hiddenItems[hiddenItems.length - 1]?.path}
                className="text-muted-foreground hover:bg-accent hover:text-foreground shrink-0 cursor-pointer rounded px-1 py-0.5 font-mono transition-colors disabled:pointer-events-none"
              >
                …
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="start"
              className="ui-density-adaptive max-w-80 min-w-52"
            >
              {hiddenItems.map((item, index) => (
                <DropdownMenuItem
                  key={item.path}
                  title={item.path}
                  style={{ paddingLeft: `${8 + Math.min(index, 4) * 10}px` }}
                  className="flex items-center gap-2"
                  onSelect={() => onNavigate?.(item.path)}
                >
                  <Folder className="text-primary shrink-0" />
                  <div className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-medium">
                      {item.name}
                    </span>
                    <span className="text-muted-foreground block truncate font-mono text-[10.5px]">
                      {item.path}
                    </span>
                  </div>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <span
            aria-hidden
            className="text-muted-foreground/45 shrink-0 font-mono text-[11px] select-none"
          >
            /
          </span>
        </>
      ) : null}

      {visibleItems.map((item, index) => {
        const last = index === visibleItems.length - 1;
        return (
          <span
            key={item.path}
            className={
              last ? "flex min-w-0 items-center" : "flex shrink-0 items-center"
            }
          >
            {index > 0 ? (
              <span
                aria-hidden
                className="text-muted-foreground/45 shrink-0 font-mono text-[11px] select-none"
              >
                /
              </span>
            ) : null}
            <button
              type="button"
              onClick={() => (last ? onStartEdit() : onNavigate?.(item.path))}
              disabled={loading || !onNavigate}
              title={last ? t`点击编辑路径` : item.path}
              className={
                last
                  ? "text-foreground hover:bg-accent min-w-0 cursor-pointer truncate rounded px-1 py-0.5 font-medium transition-colors"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground max-w-36 cursor-pointer truncate rounded px-1 py-0.5 transition-colors"
              }
            >
              {item.name}
            </button>
          </span>
        );
      })}
    </nav>
  );
}
