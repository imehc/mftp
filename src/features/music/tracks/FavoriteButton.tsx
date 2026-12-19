import { useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { Heart } from "lucide-react";

import type { MusicTrack } from "~/bindings";
import { Button } from "~/components/ui/button";

import { libraryQuery } from "../queries";
import { trackKey } from "../session";
import { useMusicActions } from "./use-music-actions";

export default function FavoriteButton({
  track,
  size = "icon-sm",
  className,
}: {
  track: MusicTrack;
  size?: "icon-xs" | "icon-sm" | "icon";
  className?: string;
}) {
  const { t } = useLingui();
  const library = useQuery(libraryQuery());
  const favorite =
    library.data?.favorites.some(
      (item) => trackKey(item) === trackKey(track),
    ) ?? false;
  const actions = useMusicActions();
  const label = favorite ? t({ message: "取消收藏" }) : t({ message: "收藏" });

  return (
    <Button
      type="button"
      variant="ghost"
      size={size}
      disabled={actions.busy || !library.data}
      aria-pressed={favorite}
      aria-label={label}
      title={label}
      className={cn(favorite && "text-primary hover:text-primary", className)}
      onClick={() =>
        void actions.run(() =>
          actions.update({ type: "favorite", track, favorite: !favorite }),
        )
      }
    >
      <Heart fill={favorite ? "currentColor" : "none"} aria-hidden />
    </Button>
  );
}
