import { useState } from "react";
import { FileAudio2, Film, Youtube } from "lucide-react";

import { buildThumbnailUrl } from "@/lib/api";
import { cn } from "@/lib/utils";

type ThumbnailProps = {
  id: number;
  hasThumbnail: boolean;
  sourceType: string;
  className?: string;
};

/** Video thumbnail with a source icon when there is none or it fails to load. */
export function Thumbnail({ id, hasThumbnail, sourceType, className }: ThumbnailProps) {
  // Keyed by URL so a reused row id (SQLite reuses them after a delete) gets a fresh attempt.
  const src = hasThumbnail ? buildThumbnailUrl(id) : null;
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const Icon = sourceType === "audio" ? FileAudio2 : sourceType === "video" ? Film : Youtube;

  return (
    <div className={cn("relative shrink-0 overflow-hidden rounded-sm bg-black/10", className)}>
      {src && failedSrc !== src ? (
        <img
          alt=""
          className="h-full w-full object-cover"
          decoding="async"
          loading="lazy"
          onError={() => setFailedSrc(src)}
          src={src}
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center opacity-60">
          <Icon aria-hidden size={16} strokeWidth={1.75} />
        </div>
      )}
    </div>
  );
}
