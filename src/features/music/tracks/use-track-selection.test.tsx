// @vitest-environment happy-dom

import { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { type TrackSelection, useTrackSelection } from "./use-track-selection";

let root: Root;
let container: HTMLDivElement;

function Harness({
  ids,
  scopeKey,
  onChange,
}: {
  ids: string[];
  scopeKey: string;
  onChange: (value: TrackSelection) => void;
}) {
  const selection = useTrackSelection(ids, scopeKey);
  useEffect(() => {
    onChange(selection);
  }, [onChange, selection]);
  return null;
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe("歌曲多选状态管理", () => {
  it("支持进入多选、单选、全选、取消全选与退出", async () => {
    let latest: TrackSelection | null = null;

    const capture = (value: TrackSelection) => {
      latest = value;
    };

    const renderHarness = async (ids: string[], scopeKey: string) => {
      await act(async () => {
        root.render(
          <Harness ids={ids} scopeKey={scopeKey} onChange={capture} />,
        );
      });
    };

    await renderHarness(["a", "b", "c"], "discover");
    expect(latest!.selecting).toBe(false);

    await act(async () => latest!.enter());
    expect(latest!.selecting).toBe(true);
    expect(latest!.selectedCount).toBe(0);

    await act(async () => latest!.toggle("a"));
    expect(latest!.selectedCount).toBe(1);
    expect(latest!.indeterminate).toBe(true);
    expect(latest!.allSelected).toBe(false);

    await act(async () => latest!.toggleAll());
    expect(latest!.selectedCount).toBe(3);
    expect(latest!.allSelected).toBe(true);
    expect(latest!.indeterminate).toBe(false);

    await act(async () => latest!.toggleAll());
    expect(latest!.selectedCount).toBe(0);

    await act(async () => latest!.exit());
    expect(latest!.selecting).toBe(false);
  });

  it("切换分区或列表清空时自动退出多选并清空勾选", async () => {
    let latest: TrackSelection | null = null;

    const capture = (value: TrackSelection) => {
      latest = value;
    };

    const renderHarness = async (ids: string[], scopeKey: string) => {
      await act(async () => {
        root.render(
          <Harness ids={ids} scopeKey={scopeKey} onChange={capture} />,
        );
      });
    };

    await renderHarness(["a", "b"], "favorites");
    await act(async () => latest!.enter());
    await act(async () => latest!.toggle("a"));
    expect(latest!.selectedCount).toBe(1);

    await renderHarness(["a", "b"], "downloads");
    expect(latest!.selecting).toBe(false);
    expect(latest!.selectedCount).toBe(0);

    await act(async () => latest!.enter());
    await act(async () => latest!.toggle("a"));
    await renderHarness([], "downloads");
    expect(latest!.selecting).toBe(false);
    expect(latest!.selectedCount).toBe(0);
  });
});
