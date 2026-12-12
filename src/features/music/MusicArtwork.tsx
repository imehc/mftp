import { cn } from "cn";
import { Music2 } from "lucide-react";
import { useState } from "react";

export default function MusicArtwork({
  url,
  className,
}: {
  url: string;
  className?: string;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  return url && failedUrl !== url ? (
    <img
      src={url}
      alt=""
      loading="lazy"
      referrerPolicy="no-referrer"
      className={cn(
        "ring-border/60 aspect-square size-full rounded-lg object-cover ring-1 ring-inset",
        className,
      )}
      onError={() => setFailedUrl(url)}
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
