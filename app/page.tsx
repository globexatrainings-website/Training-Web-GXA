"use client";

import { useEffect, useMemo, useState, useCallback, useRef } from "react";
import Link from "next/link";
import { supabase, supabaseConfigured } from "@/lib/supabase";
import { COUNTRIES, PARTS, TrainingVideo, VISA_TYPES } from "@/lib/types";

function getDriveFileId(raw: string) {
  const match =
    raw.match(/\/file\/d\/([^/?]+)/) ||
    raw.match(/[?&]id=([^&]+)/);

  return match?.[1] ?? null;
}

function driveEmbedUrl(raw: string) {
  const id = getDriveFileId(raw);

  if (id) {
    return `https://drive.google.com/file/d/${id}/preview`;
  }

  return raw;
}

function getYouTubeId(raw: string) {
  const match = raw.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/
  );

  return match?.[1] ?? null;
}

// Google's uc?export=view links and Drive share links no longer render in an
// <img>, so every Drive id is tried through the image hosts in turn.
function thumbnailSources(thumbnailUrl: string, videoUrl: string) {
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

function ThumbImage({
  sources,
  className,
}: {
  sources: string[];
  className?: string;
}) {
  const [index, setIndex] = useState(0);
  const key = sources.join(" ");

  useEffect(() => {
    setIndex(0);
  }, [key]);

  const src = sources[index];

  if (!src) return null;

  return (
    <img
      src={src}
      alt=""
      className={className}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setIndex((current) => current + 1)}
    />
  );
}

const WATCHED_KEY = "globexa-watched-lessons";

function readWatchedIds(): string[] {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(WATCHED_KEY) ?? "[]");

    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === "string")
      : [];
  } catch {
    return [];
  }
}

function rememberWatchedId(id: string) {
  try {
    const next = [id, ...readWatchedIds().filter((item) => item !== id)].slice(
      0,
      60
    );

    window.localStorage.setItem(WATCHED_KEY, JSON.stringify(next));

    return next;
  } catch {
    return [id];
  }
}

export default function HomePage() {
  const [part, setPart] = useState(1);
  const [videos, setVideos] = useState<TrainingVideo[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<TrainingVideo | null>(null);
  const watchRef = useRef<HTMLDivElement>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [welcomeDismissed, setWelcomeDismissed] = useState(false);
  const [country, setCountry] = useState("all");
  const [visaType, setVisaType] = useState("all");
  const [watchedIds, setWatchedIds] = useState<string[]>([]);

  const loadVideos = useCallback(async () => {
    if (!supabase) return;

    const { data, error } = await supabase
      .from("training_videos")
      .select("*")
      .order("part_number", { ascending: true })
      .order("created_at", { ascending: true });

    if (!error && data) {
      setVideos(data as TrainingVideo[]);
    } else if (error) {
      console.error("Unable to load videos:", error.message);
    }

    setLoading(false);
  }, []);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      setAuthChecked(true);
      window.location.href = "/login";
      return;
    }

    let alive = true;

    async function initialize() {
      const { data } = await supabase!.auth.getSession();

      if (!alive) return;

      if (!data.session) {
        window.location.href = "/login";
        return;
      }

      await loadVideos();

      if (alive) setAuthChecked(true);
    }

    initialize();

    const refreshInterval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        loadVideos();
      }
    }, 15000);

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        loadVideos();
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);

    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        if (!session) {
          window.location.href = "/login";
        }
      }
    );

    return () => {
      alive = false;
      window.clearInterval(refreshInterval);
      document.removeEventListener("visibilitychange", handleVisibility);
      listener.subscription.unsubscribe();
    };
  }, [loadVideos]);

  useEffect(() => {
    if (!selected) return;

    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSelected(null);
    };

    document.addEventListener("keydown", handleKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", handleKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [selected]);

  useEffect(() => {
    watchRef.current?.scrollTo({ top: 0 });
  }, [selected?.id]);

  useEffect(() => {
    setWatchedIds(readWatchedIds());
  }, []);

  // Opening a lesson adds it to the watched list
  function openVideo(video: TrainingVideo) {
    setSelected(video);
    setWatchedIds(rememberWatchedId(video.id));
  }

  const upNext = useMemo(() => {
    if (!selected) return [];

    const samePart = videos.filter(
      (v) => v.part_number === selected.part_number && v.id !== selected.id
    );
    const others = videos.filter((v) => v.part_number !== selected.part_number);

    return [...samePart, ...others].slice(0, 8);
  }, [videos, selected]);

  // A country or visa filter searches the whole library, not just one part
  const scopeFilter = country !== "all" || visaType !== "all";
  const hasFilters = scopeFilter || search.trim() !== "";
  const scopeLabel = scopeFilter
    ? "All parts"
    : PARTS[part - 1]?.label ?? `Part ${part}`;

  const filterSummary = [
    country !== "all" ? country : null,
    visaType !== "all" ? visaType : null,
    search.trim() ? `“${search.trim()}”` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  function clearFilters() {
    setCountry("all");
    setVisaType("all");
    setSearch("");
  }

  const visibleVideos = useMemo(
    () =>
      videos
        .filter((v) => scopeFilter || v.part_number === part)
        .filter((v) => country === "all" || v.country === country)
        .filter((v) => visaType === "all" || v.visa_type === visaType)
        .filter((v) =>
          `${v.title} ${v.description ?? ""}`
            .toLowerCase()
            .includes(search.toLowerCase())
        )
        .slice(0, 15),
    [videos, part, search, country, visaType, scopeFilter]
  );

  const partCounts = useMemo(() => {
    const counts = new Map<number, number>();

    for (const video of videos) {
      counts.set(video.part_number, (counts.get(video.part_number) ?? 0) + 1);
    }

    return counts;
  }, [videos]);

  const watchedVideos = useMemo(
    () =>
      watchedIds
        .map((id) => videos.find((video) => video.id === id))
        .filter((video): video is TrainingVideo => Boolean(video)),
    [watchedIds, videos]
  );

  return (
    <main className="shell">

      <header className="topbar">
        <Link href="/" className="brand">
          <img
            src="/Globexa_logo.jpg"
            alt="Globexa Immigration"
            className="portal-brand-logo"
          />
          <span className="brand-divider"></span>
          <span className="brand-text">TRAINING PORTAL</span>
        </Link>

        <div className="header-actions">
          <Link href="/admin" className="admin-link">
            Admin login
          </Link>

          <button
            className="logout-btn"
            onClick={async () => {
              await supabase?.auth.signOut();
              window.location.href = "/login";
            }}
          >
            Log out
          </button>
        </div>
      </header>

      <section className="hero">
        <p className="eyebrow">LEARNING RESOURCE CENTRE</p>
        <h1>Training Video Library</h1>
        <p className="hero-copy">
          Select a training part and watch the lessons at your own pace.
        </p>

        <div className="hero-stats">
          <div className="hero-stat">
            <strong>{loading ? "—" : videos.length}</strong>
            <span>Lessons published</span>
          </div>
          <div className="hero-stat">
            <strong>{loading ? "—" : partCounts.size}</strong>
            <span>Parts in the library</span>
          </div>
          <div className="hero-stat">
            <strong>15</strong>
            <span>Lessons per part</span>
          </div>
        </div>
      </section>

      {!supabaseConfigured && (
        <div className="notice">
          <strong>Setup required:</strong> Connect this website to Supabase
          before trainees can sign in.
        </div>
      )}

      {authChecked && !welcomeDismissed && (
        <div className="notice">
          <span className="notice-icon" aria-hidden="true">✓</span>
          <p>Signed in successfully. Your training access is active.</p>
          <button
            type="button"
            className="notice-close"
            onClick={() => setWelcomeDismissed(true)}
            aria-label="Dismiss message"
          >
            ×
          </button>
        </div>
      )}

      <section className="library">
        <div className="library-head">
          <div>
            <p className="eyebrow">VIDEO COLLECTION</p>
            <h2>Browse training videos</h2>
            <p className="count-line">
              {scopeLabel} · {visibleVideos.length} lesson
              {visibleVideos.length === 1 ? "" : "s"}
              {search ? ` matching “${search}”` : ""}
            </p>
          </div>

          <div className="controls">
            <div className="search-field">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>
              <input
                type="search"
                aria-label="Search videos"
                placeholder="Search this part..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
        </div>

        <div className="part-rail" role="group" aria-label="Training parts">
          {PARTS.map((p) => (
            <button
              key={p.number}
              type="button"
              className="part-chip"
              aria-pressed={!scopeFilter && part === p.number}
              onClick={() => {
                setPart(p.number);
                setCountry("all");
                setVisaType("all");
              }}
            >
              <span className="sr-only">{p.label}</span>
              <span aria-hidden="true">
                {p.start}–{p.end}
              </span>
              <span className="part-chip-count" aria-hidden="true">
                {partCounts.get(p.number) ?? 0}
              </span>
            </button>
          ))}
        </div>

        <div className="filter-rows">
          <div className="filter-row" role="group" aria-label="Filter by country">
            <span className="filter-label">Country</span>
            <div className="filter-chips">
              <button
                type="button"
                className="filter-chip"
                aria-pressed={country === "all"}
                onClick={() => setCountry("all")}
              >
                All
              </button>
              {COUNTRIES.map((name) => (
                <button
                  key={name}
                  type="button"
                  className="filter-chip"
                  aria-pressed={country === name}
                  onClick={() => setCountry(name)}
                >
                  {name}
                </button>
              ))}
            </div>
          </div>

          <div
            className="filter-row"
            role="group"
            aria-label="Filter by visa type"
          >
            <span className="filter-label">Visa type</span>
            <div className="filter-chips">
              <button
                type="button"
                className="filter-chip"
                aria-pressed={visaType === "all"}
                onClick={() => setVisaType("all")}
              >
                All
              </button>
              {VISA_TYPES.map((name) => (
                <button
                  key={name}
                  type="button"
                  className="filter-chip"
                  aria-pressed={visaType === name}
                  onClick={() => setVisaType(name)}
                >
                  {name}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="library-body">
          <div className="library-main">
        {loading ? (
          <div className="skeleton-grid" aria-hidden="true">
            {[0, 1, 2, 3, 4, 5].map((item) => (
              <div className="skeleton-card" key={item}>
                <div className="skeleton-thumb"></div>
                <div className="skeleton-body">
                  <div className="skeleton-line short"></div>
                  <div className="skeleton-line mid"></div>
                </div>
              </div>
            ))}
          </div>
        ) : visibleVideos.length === 0 ? (
          <div className="empty-card">
            <div className="empty-icon">▶</div>
            <h3>{hasFilters ? "No matching videos" : "No videos added yet"}</h3>
            <p>
              {hasFilters
                ? `No lesson ${scopeFilter ? "in the library" : `in ${scopeLabel}`} matches ${filterSummary}.`
                : `Training videos for ${scopeLabel} will appear here.`}
            </p>
            {hasFilters && (
              <button
                type="button"
                className="empty-clear"
                onClick={clearFilters}
              >
                Clear filters
              </button>
            )}
          </div>
        ) : (
          <div className="video-grid">
            {visibleVideos.map((video) => {
              return (
                <button
                  className="video-card"
                  key={video.id}
                  onClick={() => openVideo(video)}
                  aria-label={`Play ${video.title}`}
                >
                  <div className="thumb-wrap">
                    <ThumbImage
                      sources={thumbnailSources(
                        video.thumbnail_url,
                        video.video_url
                      )}
                      className="thumb"
                    />
                    <span className="play" aria-hidden="true">▶</span>
                  </div>

                  <div className="video-info">
                    <div className="video-tags">
                      <span className="part-badge">
                        {PARTS[part - 1]?.label}
                      </span>
                      {video.country && (
                        <span className="video-number">{video.country}</span>
                      )}
                      {video.visa_type && (
                        <span className="video-number">{video.visa_type}</span>
                      )}
                    </div>
                    <h3>{video.title}</h3>
                    {video.description && <p>{video.description}</p>}
                  </div>
                </button>
              );
            })}
          </div>
        )}
          </div>

          <aside className="library-side" aria-label="Watched lessons">
            <div className="side-head">
              <h3>Watched videos</h3>
              <span>{watchedVideos.length} seen</span>
            </div>

            {watchedVideos.length === 0 ? (
              <p className="side-empty">
                Lessons you open are listed here, so you can pick up where you
                stopped.
              </p>
            ) : (
              <div className="watched-list">
                {watchedVideos.map((video) => {
                  return (
                    <button
                      key={video.id}
                      type="button"
                      className="watched-item"
                      onClick={() => openVideo(video)}
                    >
                      <span className="watched-thumb">
                        <ThumbImage
                          sources={thumbnailSources(
                            video.thumbnail_url,
                            video.video_url
                          )}
                        />
                      </span>
                      <span className="watched-text">
                        <strong>{video.title}</strong>
                        <small>
                          {PARTS.find((p) => p.number === video.part_number)
                            ?.label ?? `Part ${video.part_number}`}
                        </small>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </aside>
        </div>

        <div className="pagination-note">
          <span>Showing up to 15 videos</span>
          <span className="dot" aria-hidden="true">·</span>
          <span>{scopeLabel}</span>
          <span className="dot" aria-hidden="true">·</span>
          <span>Auto-refresh every 15 seconds</span>
        </div>
      </section>

      <footer className="footer">
        <span>
          <strong>Globexa Immigration</strong> · Training Portal
        </span>
        <span>Confidential learning material for registered trainees</span>
      </footer>

      {selected && (
        <div
          className="modal-backdrop"
          onClick={() => setSelected(null)}
          role="dialog"
          aria-modal="true"
          aria-label={selected.title}
        >
          <div
            className="player-modal"
            onClick={(e) => e.stopPropagation()}
            ref={watchRef}
          >
            <div className="watch-bar">
              <div>
                <span className="eyebrow">NOW PLAYING</span>
                <h2>{selected.title}</h2>
              </div>

              <button
                className="close"
                onClick={() => setSelected(null)}
                aria-label="Close video"
              >
                ×
              </button>
            </div>

            <div className="watch">
              <div className="watch-main">
                <div className="player-frame">
                  <iframe
                    src={driveEmbedUrl(selected.video_url)}
                    title={selected.title}
                    allow="autoplay; fullscreen; picture-in-picture"
                    allowFullScreen
                    loading="eager"
                  />
                </div>

                <div className="watch-title">
                  <div className="video-tags">
                    <span className="part-badge">
                      {PARTS.find((p) => p.number === selected.part_number)?.label ??
                        `Part ${selected.part_number}`}
                    </span>
                    <span className="video-number">Lesson</span>
                  </div>
                  <h2>{selected.title}</h2>
                  <p className="watch-meta">
                    {selected.description ?? "Training lesson"} · Added{" "}
                    {new Date(selected.created_at).toLocaleDateString()}
                  </p>
                </div>
              </div>

              <aside className="watch-side">
                <div className="side-head">
                  <h3>Up next</h3>
                  <span>{upNext.length} lessons</span>
                </div>

                <div className="up-next">
                  {upNext.map((video) => {
                    return (
                      <button
                        key={video.id}
                        type="button"
                        className="up-next-item"
                        onClick={() => openVideo(video)}
                      >
                        <span className="up-next-thumb">
                          <ThumbImage
                            sources={thumbnailSources(
                              video.thumbnail_url,
                              video.video_url
                            )}
                          />
                        </span>
                        <span className="up-next-text">
                          <strong>{video.title}</strong>
                          <small>
                            {PARTS.find((p) => p.number === video.part_number)?.label ??
                              `Part ${video.part_number}`}
                          </small>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </aside>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
