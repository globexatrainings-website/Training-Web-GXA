"use client";

import { useEffect, useMemo, useState, useCallback, useRef } from "react";
import Link from "next/link";
import { supabase, supabaseConfigured } from "@/lib/supabase";
import { PARTS, TrainingVideo } from "@/lib/types";
import { QuizPanel, type QuizQuestion } from "@/components/QuizPanel";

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

function driveThumbnailUrl(raw: string) {
  const id = getDriveFileId(raw);

  if (!id) return "";

  return `https://drive.google.com/thumbnail?id=${id}&sz=w1200`;
}

export default function HomePage() {
  const [part, setPart] = useState(1);
  const [videos, setVideos] = useState<TrainingVideo[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<TrainingVideo | null>(null);
  const [quizQuestions, setQuizQuestions] = useState<QuizQuestion[]>([]);
  const [quizLoading, setQuizLoading] = useState(false);
  const [quizError, setQuizError] = useState<string | null>(null);
  const watchRef = useRef<HTMLDivElement>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [welcomeDismissed, setWelcomeDismissed] = useState(false);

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
    setQuizQuestions([]);
    setQuizError(null);
    watchRef.current?.scrollTo({ top: 0 });
  }, [selected?.id]);

  const upNext = useMemo(() => {
    if (!selected) return [];

    const samePart = videos.filter(
      (v) => v.part_number === selected.part_number && v.id !== selected.id
    );
    const others = videos.filter((v) => v.part_number !== selected.part_number);

    return [...samePart, ...others].slice(0, 8);
  }, [videos, selected]);

  async function generateQuiz(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;

    const formData = new FormData(event.currentTarget);
    formData.set("title", selected.title);

    setQuizLoading(true);
    setQuizError(null);

    try {
      const res = await fetch("/api/quiz/generate", {
        method: "POST",
        body: formData,
      });
      const payload = await res.json();

      if (!res.ok) throw new Error(payload?.error ?? "Quiz generation failed.");

      setQuizQuestions(Array.isArray(payload.questions) ? payload.questions : []);
    } catch (err) {
      setQuizError(
        err instanceof Error ? err.message : "Quiz generation failed."
      );
    } finally {
      setQuizLoading(false);
    }
  }

  const visibleVideos = useMemo(
    () =>
      videos
        .filter((v) => v.part_number === part)
        .filter((v) =>
          `${v.title} ${v.description ?? ""}`
            .toLowerCase()
            .includes(search.toLowerCase())
        )
        .slice(0, 15),
    [videos, part, search]
  );

  const partCounts = useMemo(() => {
    const counts = new Map<number, number>();

    for (const video of videos) {
      counts.set(video.part_number, (counts.get(video.part_number) ?? 0) + 1);
    }

    return counts;
  }, [videos]);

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
              {PARTS[part - 1]?.label} · {visibleVideos.length} lesson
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
              aria-pressed={part === p.number}
              onClick={() => setPart(p.number)}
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
            <h3>{search ? "No matching videos" : "No videos added yet"}</h3>
            <p>
              {search
                ? `Nothing in ${PARTS[part - 1]?.label} matches your search.`
                : `Training videos for ${PARTS[part - 1]?.label} will appear here.`}
            </p>
          </div>
        ) : (
          <div className="video-grid">
            {visibleVideos.map((video) => {
              const thumbnail =
                video.thumbnail_url?.trim() ||
                driveThumbnailUrl(video.video_url);

              return (
                <button
                  className="video-card"
                  key={video.id}
                  onClick={() => setSelected(video)}
                  aria-label={`Play ${video.title}`}
                >
                  <div className="thumb-wrap">
                    {thumbnail && (
                      <img
                        src={thumbnail}
                        alt=""
                        className="thumb"
                        loading="lazy"
                        onError={(e) => {
                          const img = e.currentTarget;
                          const fallback = driveThumbnailUrl(video.video_url);

                          if (
                            fallback &&
                            img.dataset.fallbackTried !== "true"
                          ) {
                            img.dataset.fallbackTried = "true";
                            img.src = fallback;
                          } else {
                            img.style.display = "none";
                          }
                        }}
                      />
                    )}
                    <span className="play" aria-hidden="true">▶</span>
                  </div>

                  <div className="video-info">
                    <div className="video-tags">
                      <span className="part-badge">
                        {PARTS[part - 1]?.label}
                      </span>
                      <span className="video-number">Lesson</span>
                    </div>
                    <h3>{video.title}</h3>
                    {video.description && <p>{video.description}</p>}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        <div className="pagination-note">
          <span>Showing up to 15 videos</span>
          <span className="dot" aria-hidden="true">·</span>
          <span>{PARTS[part - 1]?.label}</span>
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

                <section className="quiz-block">
                  <div className="quiz-block-head">
                    <h3>Lesson quiz</h3>
                    <p>Generate multiple-choice questions from the lesson video.</p>
                  </div>

                  {quizQuestions.length ? (
                    <QuizPanel
                      videoId={selected.id}
                      questions={quizQuestions}
                      variant="below"
                    />
                  ) : (
                    <form className="quiz-generate" onSubmit={generateQuiz}>
                      <label>
                        <span>Video file</span>
                        <input type="file" name="video" accept="video/*" required />
                      </label>
                      <label>
                        <span>Questions</span>
                        <select name="count" defaultValue="5">
                          <option value="3">3</option>
                          <option value="5">5</option>
                          <option value="10">10</option>
                        </select>
                      </label>
                      <button
                        type="submit"
                        className="primary-btn"
                        disabled={quizLoading}
                      >
                        {quizLoading ? "Generating…" : "Generate quiz"}
                      </button>
                      {quizError && <p className="form-error">{quizError}</p>}
                    </form>
                  )}
                </section>
              </div>

              <aside className="watch-side">
                <div className="side-head">
                  <h3>Up next</h3>
                  <span>{upNext.length} lessons</span>
                </div>

                <div className="up-next">
                  {upNext.map((video) => {
                    const thumbnail =
                      video.thumbnail_url?.trim() ||
                      driveThumbnailUrl(video.video_url);

                    return (
                      <button
                        key={video.id}
                        type="button"
                        className="up-next-item"
                        onClick={() => setSelected(video)}
                      >
                        <span className="up-next-thumb">
                          {thumbnail && (
                            <img src={thumbnail} alt="" loading="lazy" />
                          )}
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
