import {
  closeSearchPanel,
  findNext,
  findPrevious,
  getSearchQuery,
  openSearchPanel,
  replaceAll,
  replaceNext,
  search,
  searchPanelOpen,
  SearchQuery,
  selectMatches,
  setSearchQuery,
} from "@codemirror/search";
import { useLingui } from "@lingui/react/macro";
import {
  type EditorView,
  type ReactCodeMirrorRef,
  runScopeHandlers,
} from "@uiw/react-codemirror";
import { ArrowDown, ArrowUp, X } from "lucide-react";
import {
  type KeyboardEvent,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";

import { ActionGroup, ActionGroupItem } from "~/components/ui/action-group";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { FilterPopover, SearchInput } from "~/components/workbench";
import { MaterialInput } from "~/components/workbench/MaterialInput";

const nativeSearch = search();

type SearchPanel = {
  view: EditorView;
  dom: HTMLElement;
  query: SearchQuery;
};

/** 由编辑器管理面板的生存期。Portal 沿用页面的语言、材质上下文和就绪协议。 */
export function useFormatterSearch(
  editor: RefObject<ReactCodeMirrorRef | null>,
  liquid: boolean,
) {
  const [panel, setPanel] = useState<SearchPanel | null>(null);
  const [materialSearch] = useState(() =>
    search({
      createPanel(view) {
        const dom = document.createElement("div");
        return {
          dom,
          mount() {
            setPanel({ dom, view, query: getSearchQuery(view.state) });
          },
          update({ startState, state }) {
            const query = getSearchQuery(state);
            if (query !== getSearchQuery(startState))
              setPanel({ dom, view, query });
          },
          destroy() {
            setPanel((current) => (current?.dom === dom ? null : current));
          },
        };
      },
    }),
  );

  // 扩展重配保留已打开的旧面板，仅在跨材质边界时重建面板并还原原查询。
  const previous = useRef(liquid);
  useEffect(() => {
    if (previous.current === liquid) return;
    previous.current = liquid;
    const view = editor.current?.view;
    if (!view || !searchPanelOpen(view.state)) return;
    const query = getSearchQuery(view.state);
    closeSearchPanel(view);
    openSearchPanel(view);
    view.dispatch({ effects: setSearchQuery.of(query) });
  }, [editor, liquid]);

  return {
    extension: liquid ? materialSearch : nativeSearch,
    content: panel
      ? createPortal(<FormatterSearch {...panel} />, panel.dom)
      : null,
  };
}

function FormatterSearch({ view, query, dom }: SearchPanel) {
  const { t } = useLingui();
  const field = useRef<HTMLInputElement>(null);
  const phrase = (key: string) => view.state.phrase(key);

  useEffect(() => {
    const input = field.current;
    if (!input) return;

    // 首次绘制可能暂时锁定输入框，待共享边界解除锁定后再交付焦点。
    const focus = () => {
      if (input.closest("[inert]")) return;
      cancelAnimationFrame(frame);
      observer.disconnect();
      input.focus();
      input.select();
    };

    const observer = new MutationObserver(focus);
    observer.observe(dom.closest("main") ?? dom, {
      subtree: true,
      attributes: true,
      attributeFilter: ["inert"],
    });
    const frame = requestAnimationFrame(focus);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [dom]);

  function change(patch: Partial<SearchQuery>) {
    const next = new SearchQuery({ ...getSearchQuery(view.state), ...patch });
    view.dispatch({ effects: setSearchQuery.of(next) });
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    // 匹配选项在 Portal 中，Esc 只关闭当前弹层。
    if (!event.currentTarget.contains(event.target as Node)) return;
    if (event.nativeEvent.isComposing || event.key === "Process") return;
    if (runScopeHandlers(view, event.nativeEvent, "search-panel")) {
      event.preventDefault();
      return;
    }
    if (event.key !== "Enter" || !(event.target instanceof HTMLInputElement))
      return;
    event.preventDefault();
    if (!query.valid) return;
    if (event.target.name === "replace") replaceNext(view);
    else if (event.shiftKey) findPrevious(view);
    else findNext(view);
  }

  const options = [
    ["caseSensitive", "match case"],
    ["regexp", "regexp"],
    ["wholeWord", "by word"],
  ] as const;

  return (
    <div
      data-formatter-search=""
      data-material-panel=""
      data-search-toolbar=""
      data-liquid-toolbar=""
      className="relative overflow-clip px-(--formatter-page-gutter) py-(--formatter-toolbar-space) font-sans text-sm"
      onKeyDown={handleKeyDown}
    >
      <div className="flex min-w-0 flex-col gap-(--formatter-toolbar-space)">
        <div className="flex min-w-0 flex-wrap items-center gap-(--formatter-toolbar-gap) pr-[calc(var(--liquid-search-height)+var(--formatter-toolbar-space))]">
          <SearchInput
            ref={field}
            main-field="true"
            name="search"
            materialVariant="field"
            className="max-w-(--liquid-search-max-width) min-w-[min(9rem,100%)] flex-1"
            aria-label={phrase("Find")}
            placeholder={phrase("Find")}
            aria-invalid={!!query.search && !query.valid}
            value={query.search}
            onValueChange={(search) => change({ search })}
          />
          <FilterPopover
            label={t`搜索选项`}
            count={options.filter(([key]) => query[key]).length}
            side="top"
            className="w-56"
            onClear={() =>
              change({
                caseSensitive: false,
                regexp: false,
                wholeWord: false,
              })
            }
          >
            {options.map(([key, label]) => (
              <label
                key={key}
                data-glass-item=""
                className="flex cursor-pointer items-center gap-2 whitespace-nowrap"
              >
                <Checkbox
                  aria-label={phrase(label)}
                  checked={query[key]}
                  onCheckedChange={(checked) =>
                    change({ [key]: checked === true })
                  }
                />
                {phrase(label)}
              </label>
            ))}
          </FilterPopover>
          <ActionGroup aria-label={phrase("Find")}>
            <ActionGroupItem
              size="icon-sm"
              aria-label={phrase("next")}
              title={phrase("next")}
              disabled={!query.valid}
              onClick={() => findNext(view)}
            >
              <ArrowDown />
            </ActionGroupItem>
            <ActionGroupItem
              size="icon-sm"
              aria-label={phrase("previous")}
              title={phrase("previous")}
              disabled={!query.valid}
              onClick={() => findPrevious(view)}
            >
              <ArrowUp />
            </ActionGroupItem>
          </ActionGroup>
          <Button
            variant="outline"
            disabled={!query.valid}
            onClick={() => selectMatches(view)}
          >
            {phrase("all")}
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-(--formatter-toolbar-gap)">
          <div className="max-w-(--liquid-search-max-width) min-w-[min(9rem,100%)] flex-1">
            <MaterialInput
              name="replace"
              aria-label={phrase("Replace")}
              placeholder={phrase("Replace")}
              value={query.replace}
              onChange={(event) => change({ replace: event.target.value })}
            />
          </div>
          <Button
            variant="outline"
            disabled={!query.valid}
            onClick={() => replaceNext(view)}
          >
            {phrase("replace")}
          </Button>
          <Button
            variant="outline"
            disabled={!query.valid}
            onClick={() => replaceAll(view)}
          >
            {phrase("replace all")}
          </Button>
        </div>
      </div>
      <div className="absolute top-(--formatter-toolbar-space) right-(--formatter-page-gutter)">
        <Button
          variant="outline"
          size="icon"
          aria-label={phrase("close")}
          title={phrase("close")}
          onClick={() => closeSearchPanel(view)}
        >
          <X />
        </Button>
      </div>
    </div>
  );
}
