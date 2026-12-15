import { createRouter } from "@tanstack/react-router";

import {
  RouteErrorFallback,
  RouteNotFoundFallback,
} from "~/components/AppErrorBoundary";
import { routeTree } from "~/routeTree.gen";

export const router = createRouter({
  routeTree,
  defaultPreload: "intent",
  defaultErrorComponent: RouteErrorFallback,
  defaultNotFoundComponent: RouteNotFoundFallback,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
