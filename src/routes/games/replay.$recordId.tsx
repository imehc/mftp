import { createFileRoute } from "@tanstack/react-router";

import ReplayPage from "~/features/games/replay/ReplayPage";

export const Route = createFileRoute("/games/replay/$recordId")({
  validateSearch: (search: Record<string, unknown>) => ({
    from:
      typeof search.from === "string" &&
      /^\/(games(?:\/|\?|$)|\?(?:.*&)?category=games)/.test(search.from) &&
      !search.from.startsWith("/games/replay/")
        ? search.from
        : "/games/history",
  }),
  component: ReplayRoute,
});

function ReplayRoute() {
  const { recordId } = Route.useParams();
  const { from } = Route.useSearch();
  return <ReplayPage recordId={recordId} from={from} />;
}
