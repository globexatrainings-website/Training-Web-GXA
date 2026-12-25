import { NextRequest, NextResponse } from "next/server";
import { isPortalAdmin } from "@/lib/adminAuth";
import {
  getDriveFileId,
  getDriveFolderId,
  getYouTubeId,
  thumbnailSources,
} from "@/lib/links";

export const runtime = "nodejs";

const TIMEOUT_MS = 5000;
const THUMBNAIL_DEADLINE_MS = 7000;

type Kind = "thumbnail" | "video" | "resources";

type LinkCheck = {
  kind: Kind;
  url: string;
  ok: boolean;
  reason: string;
};

type Probe = {
  status: number;
  type: string;
  finalUrl: string;
  text?: string;
};

function isPrivateHost(hostname: string) {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");

  if (
    host === "localhost" ||
    host.endsWith(".local") ||
    host.endsWith(".localhost")
  ) {
    return true;
  }

  if (host.includes(":")) {
    return (
      host === "::1" ||
      host.startsWith("fe80:") ||
      host.startsWith("fc") ||
      host.startsWith("fd")
    );
  }

  const ip = host.match(/^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/);

  if (!ip) return false;

  const a = Number(ip[1]);
  const b = Number(ip[2]);

  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168)
  );
}

function toUrl(raw: string): URL | null {
  try {
    const url = new URL(raw.trim());

    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (isPrivateHost(url.hostname)) return null;

    return url;
  } catch {
    return null;
  }
}

// Reads only the status and headers, then drops the body so a large PDF or
// video is never downloaded just to check it.
async function probe(
  raw: string,
  readText = false
): Promise<Probe | null> {
  const url = toUrl(raw);

  if (!url) return null;

  try {
    const res = await fetch(url, {
      redirect: "follow",
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; GlobexaTrainingPortal/1.0)",
      },
    });

    const result: Probe = {
      status: res.status,
      type: (res.headers.get("content-type") ?? "").toLowerCase(),
      finalUrl: res.url,
    };

    if (readText) {
      result.text = await res.text();
    } else {
      try {
        await res.body?.cancel();
      } catch {
        // The body is already closed; nothing else to release.
      }
    }

    return result;
  } catch {
    return null;
  }
}

function needsSignIn(p: Probe) {
  return /^https:\/\/(accounts|consent)\.google\.com\//i.test(p.finalUrl);
}

function isImage(p: Probe | null) {
  return Boolean(p && p.status === 200 && p.type.startsWith("image/"));
}

function isReachable(p: Probe | null) {
  return Boolean(p && p.status >= 200 && p.status < 400 && !needsSignIn(p));
}

function rateLimited(...probes: (Probe | null)[]) {
  return probes.some((p) => p?.status === 429);
}

function failReason(p: Probe | null) {
  if (!p) return "The link could not be reached.";
  if (needsSignIn(p)) {
    return "Needs Google sign-in. Share it as Anyone with the link, Viewer.";
  }
  if (p.status === 401 || p.status === 403) {
    return "Access denied. Share it as Anyone with the link, Viewer.";
  }
  if (p.status === 404 || p.status === 410) {
    return "Page not found. Check the link.";
  }
  if (p.status === 429) {
    return "The site limited the check. Try again in a minute.";
  }
  return `The link returned HTTP ${p.status}.`;
}

async function checkThumbnail(
  thumbnailUrl: string,
  videoUrl: string
): Promise<LinkCheck> {
  const result = (ok: boolean, reason: string): LinkCheck => ({
    kind: "thumbnail",
    url: thumbnailUrl,
    ok,
    reason,
  });

  const sources = thumbnailSources(thumbnailUrl, videoUrl);
  const deadline = Date.now() + THUMBNAIL_DEADLINE_MS;
  let limited = false;

  for (const source of sources) {
    if (Date.now() > deadline) break;

    const p = await probe(source);

    if (isImage(p)) return result(true, "");
    if (p?.status === 429) limited = true;
  }

  if (limited) {
    return result(false, "Google limited the check. Wait a minute and try again.");
  }

  return result(
    false,
    "The image did not load. Share it in Drive as Anyone with the link, Viewer, or check the link."
  );
}

async function checkVideo(videoUrl: string): Promise<LinkCheck> {
  const result = (ok: boolean, reason: string): LinkCheck => ({
    kind: "video",
    url: videoUrl,
    ok,
    reason,
  });

  if (!toUrl(videoUrl)) {
    return result(false, "The video link is not a valid http(s) address.");
  }

  const driveId = getDriveFileId(videoUrl);

  if (driveId) {
    // A shared Drive file serves its poster frame from the image host, and
    // its download page; either one means trainees can open the video.
    const poster = await probe(
      `https://lh3.googleusercontent.com/d/${driveId}=w1200`
    );

    if (isImage(poster)) return result(true, "");

    const download = await probe(
      `https://drive.usercontent.google.com/download?id=${driveId}&export=download`
    );

    if (isReachable(download)) return result(true, "");

    if (rateLimited(poster, download)) {
      return result(
        false,
        "Google limited the check. Wait a minute and try again."
      );
    }

    return result(
      false,
      "The video is not shared or is missing. Set Drive sharing to Anyone with the link, Viewer."
    );
  }

  const youTubeId = getYouTubeId(videoUrl);

  if (youTubeId) {
    const thumb = await probe(
      `https://img.youtube.com/vi/${youTubeId}/hqdefault.jpg`
    );

    if (isImage(thumb)) return result(true, "");

    return result(
      false,
      "The YouTube video is private, removed or the link is wrong."
    );
  }

  const page = await probe(videoUrl);

  if (isReachable(page)) return result(true, "");

  return result(false, failReason(page));
}

async function checkResources(
  resourcesUrl: string
): Promise<LinkCheck | null> {
  if (!resourcesUrl) return null;

  const result = (ok: boolean, reason: string): LinkCheck => ({
    kind: "resources",
    url: resourcesUrl,
    ok,
    reason,
  });

  if (!toUrl(resourcesUrl)) {
    return result(false, "The resources link is not a valid http(s) address.");
  }

  const folderId = getDriveFolderId(resourcesUrl);

  if (folderId) {
    const page = await probe(
      `https://drive.google.com/drive/folders/${folderId}`,
      true
    );

    if (
      page &&
      page.status === 200 &&
      !needsSignIn(page) &&
      !(page.text ?? "").includes("You need access")
    ) {
      return result(true, "");
    }

    if (page?.status === 429) {
      return result(
        false,
        "Google limited the check. Wait a minute and try again."
      );
    }

    return result(
      false,
      "The folder is not shared or is missing. Set Drive sharing to Anyone with the link, Viewer."
    );
  }

  const driveId = getDriveFileId(resourcesUrl);

  if (driveId) {
    const download = await probe(
      `https://drive.usercontent.google.com/download?id=${driveId}&export=download`
    );

    if (isReachable(download)) return result(true, "");

    const preview = await probe(
      `https://lh3.googleusercontent.com/d/${driveId}=w1200`
    );

    if (isImage(preview)) return result(true, "");

    if (rateLimited(download, preview)) {
      return result(
        false,
        "Google limited the check. Wait a minute and try again."
      );
    }

    return result(
      false,
      "The file is not shared or is missing. Set Drive sharing to Anyone with the link, Viewer."
    );
  }

  const page = await probe(resourcesUrl);

  if (isReachable(page)) return result(true, "");

  return result(false, failReason(page));
}

type Body = {
  thumbnail_url?: string;
  video_url?: string;
  resources_url?: string | null;
};

export async function POST(request: NextRequest) {
  const token = (request.headers.get("authorization") ?? "").replace(
    /^Bearer\s+/i,
    ""
  );

  if (!(await isPortalAdmin(token))) {
    return NextResponse.json(
      { error: "Administrator access required." },
      { status: 403 }
    );
  }

  let body: Body;

  try {
    body = (await request.json()) as Body;
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const thumbnailUrl = String(body.thumbnail_url ?? "").trim();
  const videoUrl = String(body.video_url ?? "").trim();
  const resourcesUrl = String(body.resources_url ?? "").trim();

  if (!thumbnailUrl && !videoUrl && !resourcesUrl) {
    return NextResponse.json(
      { error: "This lesson has no links to check." },
      { status: 400 }
    );
  }

  try {
    const [thumbnail, video, resources] = await Promise.all([
      thumbnailUrl
        ? checkThumbnail(thumbnailUrl, videoUrl)
        : Promise.resolve<LinkCheck>({
            kind: "thumbnail",
            url: "",
            ok: false,
            reason: "The thumbnail link is empty.",
          }),
      videoUrl
        ? checkVideo(videoUrl)
        : Promise.resolve<LinkCheck>({
            kind: "video",
            url: "",
            ok: false,
            reason: "The video link is empty.",
          }),
      checkResources(resourcesUrl),
    ]);

    return NextResponse.json({
      checks: [thumbnail, video, resources].filter(Boolean),
    });
  } catch (err) {
    console.error("Link check failed:", err);

    return NextResponse.json(
      { error: "The link check failed. Try again." },
      { status: 500 }
    );
  }
}
