"use client";

import { useState } from "react";
import { thumbnailSources } from "@/lib/links";

// Tries each source in turn and moves to the next one when an image fails.
export function ThumbImage({
  thumbnailUrl,
  videoUrl,
  className,
}: {
  thumbnailUrl: string;
  videoUrl: string;
  className?: string;
}) {
  const key = `${thumbnailUrl} ${videoUrl}`;
  const [failed, setFailed] = useState({ key, count: 0 });

  // A new video starts again from its first source, with no effect needed.
  const index = failed.key === key ? failed.count : 0;
  const src = thumbnailSources(thumbnailUrl, videoUrl)[index];

  if (!src) return null;

  return (
    <img
      src={src}
      alt=""
      className={className}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed({ key, count: index + 1 })}
    />
  );
}
