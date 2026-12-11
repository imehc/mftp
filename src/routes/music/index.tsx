import { createFileRoute } from "@tanstack/react-router";

import MusicPage from "~/features/music/MusicPage";

export const Route = createFileRoute("/music/")({ component: MusicPage });
