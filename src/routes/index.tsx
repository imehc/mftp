import { createFileRoute } from "@tanstack/react-router";

import type { HomeCategory } from "~/features/home/entries";
import HomePage from "~/features/home/HomePage";
import { isHomeCategory } from "~/store/settings";

export const Route = createFileRoute("/")({
  validateSearch: (
    search: Record<string, unknown>,
  ): { category?: HomeCategory } => ({
    category: isHomeCategory(search.category) ? search.category : undefined,
  }),
  component: HomeRoute,
});

function HomeRoute() {
  const { category } = Route.useSearch();
  return <HomePage category={category} />;
}
