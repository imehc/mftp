import { createFileRoute, Outlet } from "@tanstack/react-router";

import { useRememberTool } from "~/features/navigation/use-remember-tool";

function MusicRoute() {
  useRememberTool("music");
  return <Outlet />;
}

export const Route = createFileRoute("/music")({ component: MusicRoute });
