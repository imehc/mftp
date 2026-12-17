import { ReplayRecorder } from "../recorder";
import type { ReplayRepository } from "../repository";
import type { ReplayFrame } from "../types";

interface PuzzleTimeline<State, Move> {
  id: string;
  base: State;
  moves: Move[];
  cursor: number;
  offset: number;
  completed: boolean;
}

/** 完整最终分支独立于 500 步撤销窗口；恢复时核对存档后缀与录制前缀。 */
export class PuzzleRecording<State, Move> {
  private id: string | null = null;
  private index = -1;
  private recorder: ReplayRecorder | null = null;

  constructor(
    private gameId: "sliding-puzzle" | "magic-cube",
    private apply: (state: State, move: Move) => State,
    private repository?: ReplayRepository,
  ) {}

  sync(
    data: PuzzleTimeline<State, Move>,
    position: State,
    move?: Move,
    restore = false,
  ) {
    const index = data.offset + data.cursor;
    if (this.id !== data.id) {
      let current = data.base;
      const frames: ReplayFrame[] = [
        { positions: [current], activeSeat: 0, finished: false },
      ];
      for (const entry of data.moves.slice(0, data.cursor)) {
        current = this.apply(current, entry);
        frames.push({
          positions: [current],
          activeSeat: 0,
          finished: false,
          ...(this.gameId === "magic-cube" ? { presentation: entry } : {}),
        });
      }
      this.id = data.id;
      this.index = index;
      this.recorder = new ReplayRecorder(
        {
          id: data.id,
          gameId: this.gameId,
          rulesVersion: 1,
          views: [0],
          defaultView: 0,
          frames,
          complete: true,
          startIndex: data.offset,
        },
        restore || index > 0,
        this.repository,
      );
      if (!data.completed) return;
    } else if (this.index === index) return;
    this.recorder?.record(index, {
      positions: [position],
      activeSeat: data.completed ? null : 0,
      finished: data.completed,
      ...(this.gameId === "magic-cube" && index > this.index
        ? { presentation: move }
        : {}),
    });
    this.index = index;
  }

  flush(): Promise<void> {
    return this.recorder?.flush() ?? Promise.resolve();
  }
}
