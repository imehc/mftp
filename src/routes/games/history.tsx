import { createFileRoute } from "@tanstack/react-router";

import GameHistoryPage from "~/features/games/history/GameHistoryPage";

export const Route = createFileRoute("/games/history")({
  validateSearch: (search: Record<string, unknown>): { game?: string } => ({
    game:
      typeof search.game === "string" && search.game ? search.game : undefined,
  }),
  component: HistoryRoute,
});

function HistoryRoute() {
  const { game } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <GameHistoryPage
      gameId={game}
      onFilter={(game) => void navigate({ search: { game }, replace: true })}
    />
  );
}
