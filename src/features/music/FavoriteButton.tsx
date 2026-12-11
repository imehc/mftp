import { useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import { Heart } from "lucide-react";

import type { MusicTrack } from "~/bindings";
import { Button } from "~/components/ui/button";

import { libraryQuery } from "./queries";
import { trackKey } from "./session";
import { useMusicActions } from "./use-music-actions";

export default function FavoriteButton({ track }: { track: MusicTrack }) {
  const { t } = useLingui();
  const library = useQuery(libraryQuery());
  const favorite =
    library.data?.favorites.some(
      (item) => trackKey(item) === trackKey(track),
    ) ?? false;
  const actions = useMusicActions();
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      disabled={actions.busy || !library.data}
      aria-pressed={favorite}
      aria-label={
        favorite ? t({ message: "取消收藏" }) : t({ message: "收藏" })
      }
      onClick={() =>
        void actions.run(() =>
          actions.update({ type: "favorite", track, favorite: !favorite }),
        )
      }
    >
      <Heart fill={favorite ? "currentColor" : "none"} />
    </Button>
  );
}
