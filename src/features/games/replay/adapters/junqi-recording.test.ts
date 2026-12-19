import { describe, expect, it, vi } from "vitest";

import type { JunqiOnlineSnapshot } from "../../junqi/online/online-controller";
import { applyAction, createInitialState } from "../../junqi/rules/rules";
import { projectView, viewActions } from "../../junqi/rules/visibility";
import { ReplayRepository } from "../repository";
import type { ReplayDocument } from "../types";
import { validateReplay } from "../validation";
import { JunqiRecording } from "./junqi-recording";

vi.mock("../finished-record", () => ({ recordFinishedMatch: vi.fn() }));

describe("军棋历史观察录制", () => {
  it.each(["open", "hidden", "flip"] as const)(
    "%s 保留当时遮罩，悔棋去掉旧分支，再来一局忽略旧代次",
    async (variant) => {
      const records = new Map<string, ReplayDocument>();
      const repository = new ReplayRepository({
        async read(id) {
          return structuredClone(records.get(id));
        },
        async write(data) {
          records.set(data.id, structuredClone(data));
          return [];
        },
        async remove(ids) {
          ids.forEach((id) => records.delete(id));
        },
        async clear() {
          records.clear();
        },
      });
      const recorder = new JunqiRecording(repository);
      let state = createInitialState(variant, 42);
      const snapshot = (round = 0): JunqiOnlineSnapshot => ({
        matchId: "private",
        round,
        localSeat: 1,
        view: projectView(state, 1),
        pending: false,
        end: null,
        error: null,
        rejected: null,
        rematch: null,
        undo: null,
        undoDepth: 0,
        undoNotice: null,
      });
      recorder.observe(snapshot());
      if (variant !== "flip") {
        state = applyAction(state, { type: "ready" }, 0);
        recorder.observe(snapshot());
        state = applyAction(state, { type: "ready" }, 1);
        recorder.observe(snapshot());
      }
      const before = structuredClone(state);
      state = applyAction(
        state,
        viewActions(projectView(state, state.turnSeat))[0],
        state.turnSeat,
      );
      recorder.observe(snapshot());
      const undone = { ...before, revision: state.revision + 1 };
      state = undone;
      recorder.observe(snapshot());
      if (variant === "flip") {
        state = applyAction(
          state,
          {
            type: "flip",
            at: state.board.findIndex((piece) => piece?.kind === "engineer"),
          },
          state.turnSeat,
        );
        recorder.observe(snapshot());
      }
      state = applyAction(state, { type: "concede" }, state.turnSeat);
      const terminal = snapshot();
      recorder.observe(terminal);
      recorder.observe(terminal);
      await recorder.flush();
      const replay = records.get("private:0")!;
      await expect(validateReplay(replay)).resolves.toBe(replay);
      expect(replay.frames).toHaveLength(variant === "flip" ? 3 : 4);
      expect(replay.views).toEqual([1]);
      const first = (
        replay.frames[0].positions[0] as {
          view: ReturnType<typeof projectView>;
        }
      ).view;
      expect(replay.frames[0].positions[0]).not.toHaveProperty("openState");
      expect(first).not.toHaveProperty("seed");
      if (variant !== "open") {
        const hidden = first.board.filter((piece) => piece?.face === "covered");
        expect(hidden.length).toBeGreaterThan(0);
        expect(hidden.every((piece) => piece && !("kind" in piece))).toBe(true);
      }
      state = createInitialState(variant, 84);
      recorder.observe(snapshot(1));
      recorder.observe(terminal);
      await recorder.flush();
      expect(records.get("private:1")?.frames).toHaveLength(1);
      expect(records.get("private:0")?.frames).toHaveLength(
        replay.frames.length,
      );
    },
  );
});
