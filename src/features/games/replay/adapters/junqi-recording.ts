import type { JunqiOnlineSnapshot } from "../../junqi/online/online-controller";
import type { JunqiView } from "../../junqi/view-types";
import { recordFinishedMatch } from "../finished-record";
import { ReplayRecorder } from "../recorder";
import type { ReplayRepository } from "../repository";

/** 两端均只使用本机获准的投影，房主也不把裁判真值写入回放。 */
export class JunqiRecording {
  private id = "";
  private recorder: ReplayRecorder | null = null;
  private previous: JunqiView | null = null;
  private steps: { ply: number; phase: JunqiView["phase"] }[] = [];
  private round = -1;
  private matchId = "";

  constructor(private repository?: ReplayRepository) {}

  observe(snapshot: JunqiOnlineSnapshot) {
    const { view } = snapshot;
    if (!view || snapshot.end) return;
    if (snapshot.matchId === this.matchId && snapshot.round < this.round)
      return;
    const id = `${snapshot.matchId}:${snapshot.round}`;
    const frame = {
      positions: [{ view }],
      activeSeat: view.phase === "finished" ? null : view.turnSeat,
      finished: view.phase === "finished",
    };
    if (id !== this.id) {
      this.id = id;
      this.matchId = snapshot.matchId;
      this.round = snapshot.round;
      this.previous = view;
      this.steps = [{ ply: view.ply, phase: view.phase }];
      this.recorder = new ReplayRecorder(
        {
          id,
          gameId: "junqi",
          rulesVersion: 1,
          views: [snapshot.localSeat],
          defaultView: snapshot.localSeat,
          frames: [frame],
          complete: view.revision === 0,
        },
        false,
        this.repository,
      );
      return;
    }
    if (this.previous && this.previous.revision >= view.revision) return;
    let index = this.steps.length;
    if (this.previous && view.ply < this.previous.ply) {
      index = this.steps.length - 1;
      while (
        index >= 0 &&
        !(
          this.steps[index].ply === view.ply &&
          this.steps[index].phase === view.phase
        )
      )
        index--;
      if (index < 0) return;
    }
    this.steps = [
      ...this.steps.slice(0, index),
      { ply: view.ply, phase: view.phase },
    ];
    this.recorder?.record(index, frame);
    this.previous = view;
    if (frame.finished && view.reason)
      recordFinishedMatch(
        id,
        "junqi",
        { view },
        { kind: "online" },
        snapshot.localSeat,
      );
  }

  flush() {
    return this.recorder?.flush() ?? Promise.resolve();
  }
}
