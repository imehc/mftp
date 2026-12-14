import { cn } from "cn";
import { Music2 } from "lucide-react";
import { useState } from "react";

import { useCustomArtwork } from "../downloads/custom-artwork";

export default function MusicArtwork({
  url,
  customKey,
  hasCustomArtwork = false,
  customRevision = 0,
  className,
}: {
  url: string;
  customKey?: string;
  hasCustomArtwork?: boolean;
  customRevision?: number;
  className?: string;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const customUrl = useCustomArtwork(
    customKey,
    hasCustomArtwork,
    customRevision,
  );
  const effectiveUrl = customUrl || url;

  return effectiveUrl && failedUrl !== effectiveUrl ? (
    <img
      src={effectiveUrl}
      alt=""
      loading="lazy"
      referrerPolicy="no-referrer"
      className={cn(
        "ring-border/60 aspect-square size-full rounded-lg object-cover ring-1 ring-inset",
        className,
      )}
      onError={() => setFailedUrl(effectiveUrl)}
    />
  ) : (
    <span
      className={cn(
        "bg-muted text-muted-foreground ring-border/60 flex aspect-square size-full items-center justify-center rounded-lg ring-1 ring-inset",
        className,
      )}
    >
      <Music2 aria-hidden className="size-1/2" />
    </span>
  );
}
