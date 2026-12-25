// Link helpers shared by the trainee page, the thumbnail fallback and the
// administrator link checker.

export function getDriveFileId(raw: string) {
  const value = raw.trim();

  if (!/^https?:\/\/drive\.google\.com\//i.test(value)) return null;

  const match =
    value.match(/\/file\/d\/([^/?]+)/) || value.match(/[?&]id=([^&]+)/);

  return match?.[1] ?? null;
}

export function getDriveFolderId(raw: string) {
  const value = raw.trim();

  if (!/^https?:\/\/drive\.google\.com\//i.test(value)) return null;

  const match = value.match(/\/folders\/([^/?]+)/);

  return match?.[1] ?? null;
}

export function getYouTubeId(raw: string) {
  const match = raw.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/
  );

  return match?.[1] ?? null;
}

// Google's uc?export=view links and Drive share links no longer render in an
// <img>, so every Drive id is tried through the image hosts in turn.
export function thumbnailSources(thumbnailUrl: string, videoUrl: string) {
  const sources: string[] = [];

  const add = (url: string | null | undefined) => {
    if (url && !sources.includes(url)) sources.push(url);
  };

  const thumb = thumbnailUrl?.trim();
  const thumbId = thumb ? getDriveFileId(thumb) : null;

  if (thumbId) {
    add(`https://lh3.googleusercontent.com/d/${thumbId}=w1200`);
    add(`https://drive.google.com/thumbnail?id=${thumbId}&sz=w1200`);
    add(`https://drive.google.com/uc?export=view&id=${thumbId}`);
  } else if (thumb) {
    add(thumb);
  }

  const videoId = getDriveFileId(videoUrl);

  if (videoId) {
    add(`https://lh3.googleusercontent.com/d/${videoId}=w1200`);
    add(`https://drive.google.com/thumbnail?id=${videoId}&sz=w1200`);
  }

  const youTubeId = getYouTubeId(videoUrl);

  if (youTubeId) {
    add(`https://img.youtube.com/vi/${youTubeId}/maxresdefault.jpg`);
    add(`https://img.youtube.com/vi/${youTubeId}/hqdefault.jpg`);
  }

  return sources;
}
