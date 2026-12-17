import "../../junqi/junqi.css";

import { JunqiStage } from "../../junqi/render/JunqiStage";
import type { JunqiObservation } from "../../junqi/view-types";

const ignore = () => {};

export default function JunqiReplayStage({
  position,
  animate,
  flipped,
}: {
  position: unknown;
  animate: boolean;
  flipped: boolean;
}) {
  const { view } = position as JunqiObservation;
  return (
    <JunqiStage
      viewOnly
      board={view.board}
      moveCount={view.ply}
      animate={animate}
      flipped={flipped}
      selected={null}
      targets={[]}
      selectable={[]}
      interactive={false}
      deployment={view.phase === "deployment"}
      lastMove={view.lastMove}
      onCell={ignore}
      onCancel={ignore}
    />
  );
}
