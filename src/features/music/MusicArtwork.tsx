import { Music2 } from "lucide-react";
import { useState } from "react";

export default function MusicArtwork({ url }: { url: string }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  return url && failedUrl !== url ? (
    <img
      src={url}
      alt=""
      loading="lazy"
      referrerPolicy="no-referrer"
      className="aspect-square size-full rounded-lg object-cover"
      onError={() => setFailedUrl(url)}
    />
  ) : (
    <span className="bg-muted text-muted-foreground flex aspect-square size-full items-center justify-center rounded-lg">
      <Music2 aria-hidden className="size-1/2" />
    </span>
  );
}
