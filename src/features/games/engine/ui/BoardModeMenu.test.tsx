// @vitest-environment happy-dom
import { setupI18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { BilliardsModeMenu } from "../../billiards/ui/BilliardsModeMenu";
import { GoModeMenu } from "../../go/GoModeMenu";
import { useGameSetupStore } from "../storage/setup-preferences";
import { BoardModeMenu } from "./BoardModeMenu";

vi.mock("./GameSetupLayout", () => {
  const Select = ({
    label,
    value,
    onChange,
    options,
  }: {
    label: ReactNode;
    value: string;
    onChange(value: string): void;
    options: { value: string; label: ReactNode }[];
  }) => (
    <label>
      {label}
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
  return {
    GameSetupLayout: ({
      mode,
      children,
      onStart,
      actionLabel,
    }: {
      mode: ReactNode;
      children: ReactNode;
      onStart(): void;
      actionLabel?: ReactNode;
    }) => (
      <div>
        {mode}
        {children}
        <button onClick={onStart}>{actionLabel ?? "开始对局"}</button>
      </div>
    ),
    GameSelect: Select,
    GameModeSelect: Select,
  };
});

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const i18n = setupI18n({ locale: "zh-CN", messages: { "zh-CN": {} } });

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  useGameSetupStore.setState({ games: {} });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

async function render(node: ReactNode) {
  await act(async () =>
    root.render(<I18nProvider i18n={i18n}>{node}</I18nProvider>),
  );
}

async function choose(label: string, value: string) {
  const select = [...host.querySelectorAll("label")]
    .find((node) => node.textContent?.startsWith(label))!
    .querySelector("select")!;
  await act(async () => {
    select.value = value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

it("切换模式不自动开局，围棋大小在双人和联机均进入开始参数", async () => {
  const onStart = vi.fn();
  await render(<GoModeMenu onStart={onStart} />);
  await choose("棋盘大小", "9");
  await choose("对局模式", "hotseat");
  expect(onStart).not.toHaveBeenCalled();
  expect(host.textContent).not.toContain("先后手");
  await act(async () => host.querySelector("button")!.click());
  expect(onStart).toHaveBeenLastCalledWith({ kind: "hotseat", boardSize: 9 });
  await choose("对局模式", "online");
  expect(host.querySelector("button")!.textContent).toBe("创建或加入房间");
  await act(async () => host.querySelector("button")!.click());
  expect(onStart).toHaveBeenLastCalledWith({ kind: "online", boardSize: 9 });
});

it("不支持的历史模式回退电脑，切换回来保留难度和座位", async () => {
  const onStart = vi.fn();
  useGameSetupStore
    .getState()
    .update("junqi", { mode: "hotseat", difficulty: "hard", localSeat: 1 });
  await render(
    <BoardModeMenu gameId="junqi" allowHotseat={false} onStart={onStart} />,
  );
  expect(host.querySelector("select")!.value).toBe("ai");
  await choose("对局模式", "online");
  await choose("对局模式", "ai");
  await act(async () => host.querySelector("button")!.click());
  expect(onStart).toHaveBeenCalledWith({
    kind: "ai",
    difficulty: "hard",
    localSeat: 1,
  });
});

it("斯诺克练习带上红球数，电脑参数在练习中隐藏且不会被丢弃", async () => {
  const onStart = vi.fn();
  await render(
    <BilliardsModeMenu
      discipline="snooker"
      onDisciplineChange={vi.fn()}
      onStart={onStart}
    />,
  );
  await choose("红球数", "6");
  await choose("先后手", "ai");
  await choose("对局模式", "practice");
  expect(host.textContent).not.toContain("难度");
  await act(async () => host.querySelector("button")!.click());
  expect(onStart).toHaveBeenLastCalledWith({
    kind: "practice",
    discipline: "snooker",
    reds: 6,
  });
  await choose("对局模式", "ai");
  await act(async () => host.querySelector("button")!.click());
  expect(onStart).toHaveBeenLastCalledWith({
    kind: "ai",
    discipline: "snooker",
    reds: 6,
    difficulty: "medium",
    playerBreaks: false,
  });
});
