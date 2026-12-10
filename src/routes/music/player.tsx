import { createFileRoute } from "@tanstack/react-router";

import PlayerPage from "~/features/music/PlayerPage";

export const Route = createFileRoute("/music/player")({
  component: PlayerPage,
});
