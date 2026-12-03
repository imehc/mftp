import { createFileRoute } from "@tanstack/react-router";

import { useRememberTool } from "~/features/navigation/use-remember-tool";
import TranslationTool from "~/features/translation/TranslationTool";

function TranslationRoute() {
  useRememberTool("translation");

  const { models } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <TranslationTool
      modelManagerOpen={models}
      setModelManagerOpen={(open) =>
        void navigate({ search: { models: open || undefined }, replace: true })
      }
    />
  );
}

export const Route = createFileRoute("/tools/translation")({
  validateSearch: (search: Record<string, unknown>): { models?: boolean } => ({
    models: search.models === true || undefined,
  }),
  component: TranslationRoute,
});
