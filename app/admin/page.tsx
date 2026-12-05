"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { supabase, supabaseConfigured } from "@/lib/supabase";
import { PARTS, TrainingVideo } from "@/lib/types";

const blank = {
  title: "",
  description: "",
  part_number: 1,
  video_url: "",
  thumbnail_url: ""
};

export default function AdminPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loggedIn, setLoggedIn] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [checkingAdmin, setCheckingAdmin] = useState(true);

  const [videos, setVideos] = useState<TrainingVideo[]>([]);
  const [form, setForm] = useState(blank);
  const [editing, setEditing] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  // Verify administrator permissions
  async function checkAdminAccess() {
    if (!supabase) {
      setCheckingAdmin(false);
      return false;
    }

    setCheckingAdmin(true);

    const { data: userData, error: userError } =
      await supabase.auth.getUser();

    if (userError || !userData.user) {
      setLoggedIn(false);
      setIsAdmin(false);
      setVideos([]);
      setCheckingAdmin(false);
      return false;
    }

    setLoggedIn(true);

    const { data: adminRecord, error: adminError } =
      await supabase
        .from("portal_admins")
        .select("user_id")
        .eq("user_id", userData.user.id)
        .maybeSingle();

    if (adminError || !adminRecord) {
      setIsAdmin(false);
      setVideos([]);
      setCheckingAdmin(false);
      return false;
    }

    setIsAdmin(true);

    await loadVideos();

    setCheckingAdmin(false);
    return true;
  }

  // Load training videos
  async function loadVideos() {
    if (!supabase) return;

    const { data, error } = await supabase
      .from("training_videos")
      .select("*")
      .order("part_number")
      .order("created_at");

    if (error) {
      setMessage(error.message);
      return;
    }

    setVideos((data ?? []) as TrainingVideo[]);
  }

  // Check permissions when page opens
  useEffect(() => {
    if (!supabase) {
      setCheckingAdmin(false);
      return;
    }

    checkAdminAccess();

    const {
      data: { subscription }
    } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        if (!session) {
          setLoggedIn(false);
          setIsAdmin(false);
          setVideos([]);
          setCheckingAdmin(false);
        }
      }
    );

    return () => subscription.unsubscribe();
  }, []);

  // Admin login
  async function signIn(e: FormEvent) {
    e.preventDefault();

    if (!supabase) return;

    setBusy(true);
    setMessage("");

    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password
    });

    if (error) {
      setMessage(error.message);
      setBusy(false);
      return;
    }

    const allowed = await checkAdminAccess();

    if (!allowed) {
      await supabase.auth.signOut();

      setLoggedIn(false);
      setIsAdmin(false);

      setMessage(
        "Access denied. This account is not authorised to manage videos."
      );
    }

    setBusy(false);
  }

  // Add or update video
  async function saveVideo(e: FormEvent) {
    e.preventDefault();

    if (!supabase || !isAdmin) return;

    setBusy(true);
    setMessage("");

    const payload = {
      ...form,
      description: form.description || null
    };

    const result = editing
      ? await supabase
          .from("training_videos")
          .update(payload)
          .eq("id", editing)
      : await supabase
          .from("training_videos")
          .insert(payload);

    setBusy(false);

    if (result.error) {
      setMessage(result.error.message);
      return;
    }

    setMessage(editing ? "Video updated." : "Video added.");

    setForm(blank);
    setEditing(null);

    await loadVideos();
  }

  // Edit video
  function editVideo(v: TrainingVideo) {
    if (!isAdmin) return;

    setEditing(v.id);

    setForm({
      title: v.title,
      description: v.description ?? "",
      part_number: v.part_number,
      video_url: v.video_url,
      thumbnail_url: v.thumbnail_url
    });

    window.scrollTo({
      top: 0,
      behavior: "smooth"
    });
  }

  // Delete video
  async function deleteVideo(id: string) {
    if (!supabase || !isAdmin) return;

    if (!window.confirm("Delete this video?")) return;

    const { error } = await supabase
      .from("training_videos")
      .delete()
      .eq("id", id);

    setMessage(error?.message ?? "Video deleted.");

    if (!error) {
      await loadVideos();
    }
  }

  // Sign out
  async function signOut() {
    await supabase?.auth.signOut();

    setLoggedIn(false);
    setIsAdmin(false);
    setVideos([]);
  }

  const partsInUse = useMemo(
    () => new Set(videos.map((v) => v.part_number)).size,
    [videos]
  );

  // Supabase configuration check
  if (!supabaseConfigured) {
    return (
      <main className="admin-shell">
        <Link href="/" className="back-link">
          ← Back to portal
        </Link>

        <div className="notice">
          Supabase setup is required. Check your environment variables.
        </div>
      </main>
    );
  }

  // Checking permissions
  if (checkingAdmin) {
    return (
      <main className="admin-shell">
        <p className="muted">
          Checking administrator access...
        </p>
      </main>
    );
  }

  // Admin login screen
  if (!loggedIn) {
    return (
      <main className="admin-shell">

        <Link href="/" className="back-link">
          ← Back to portal
        </Link>

        <form className="login-card" onSubmit={signIn}>

          {/* Globexa Short Logo */}
          <div className="login-brand">
            <img
              src="/Globexa_logo%20-%20Copy%20-%20Copy.png"
              alt="Globexa Logo"
            />
          </div>

          <p className="eyebrow">
            PORTAL MANAGEMENT
          </p>

          <h1>Admin login</h1>

          <p className="muted">
            Sign in using your authorised administrator account.
          </p>

          <label>
            Email address
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@example.com"
              autoComplete="username"
              required
            />
          </label>

          <label>
            Password
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              autoComplete="current-password"
              required
            />
          </label>

          <button
            className="primary-btn"
            disabled={busy}
          >
            {busy ? "Please wait..." : "Sign in"}
          </button>

          {message && (
            <p className="form-message">
              {message}
            </p>
          )}

        </form>
      </main>
    );
  }

  // Trainee without administrator permissions
  if (!isAdmin) {
    return (
      <main className="admin-shell">

        <div className="notice">
          <div>
            <h2>Administrator access required</h2>

            <p>
              Your account is registered as a trainee.
              You can watch training videos, but you cannot
              add, edit or delete videos.
            </p>
          </div>
        </div>

        <div className="form-actions">
          <Link href="/" className="primary-btn">
            Return to training library
          </Link>

          <button
            className="secondary-btn"
            onClick={signOut}
          >
            Sign out
          </button>
        </div>

      </main>
    );
  }

  // Administrator dashboard
  return (
    <main className="admin-shell">

      <header className="admin-bar">
        <div className="admin-bar-left">
          <img
            src="/Globexa_logo.jpg"
            alt="Globexa Immigration"
            className="admin-logo"
          />
          <span className="brand-divider"></span>
          <span className="brand-text">MANAGEMENT</span>
        </div>

        <div className="admin-bar-actions">
          <Link href="/" className="ghost-link">
            View portal
          </Link>

          <button
            className="secondary-btn"
            onClick={signOut}
          >
            Sign out
          </button>
        </div>
      </header>

      <section className="admin-header">
        <div>
          <p className="eyebrow">PORTAL MANAGEMENT</p>
          <h1>Manage training videos</h1>
          <p className="muted">
            Add a Google Drive video link and its thumbnail.
          </p>
        </div>

        <div className="admin-stats">
          <div className="mini-stat">
            <strong>{videos.length}</strong>
            <span>Videos</span>
          </div>
          <div className="mini-stat">
            <strong>{partsInUse}</strong>
            <span>Parts in use</span>
          </div>
        </div>
      </section>

      {/* Add or Edit Video Form */}
      <form className="editor-card" onSubmit={saveVideo}>

        <h2>
          {editing ? "Edit video" : "Add a training video"}
        </h2>

        <p className="hint">
          The selected part can contain up to 15 videos. Make sure the Drive
          video and thumbnail are shared so trainees can view them.
        </p>

        <div className="form-grid">

          <label>
            Video title

            <input
              value={form.title}
              onChange={(e) =>
                setForm({
                  ...form,
                  title: e.target.value
                })
              }
              placeholder="e.g. Introduction to the process"
              required
            />
          </label>

          <label>
            Training part

            <select
              value={form.part_number}
              onChange={(e) =>
                setForm({
                  ...form,
                  part_number: Number(e.target.value)
                })
              }
            >
              {PARTS.map((p) => (
                <option
                  key={p.number}
                  value={p.number}
                >
                  {p.label}
                </option>
              ))}
            </select>
          </label>

          <label className="wide">
            Google Drive video link

            <input
              type="url"
              value={form.video_url}
              onChange={(e) =>
                setForm({
                  ...form,
                  video_url: e.target.value
                })
              }
              placeholder="https://drive.google.com/file/d/..."
              required
            />
          </label>

          <label className="wide">
            Thumbnail image link

            <input
              type="url"
              value={form.thumbnail_url}
              onChange={(e) =>
                setForm({
                  ...form,
                  thumbnail_url: e.target.value
                })
              }
              placeholder="https://drive.google.com/uc?export=view&id=..."
              required
            />
          </label>

          <label className="wide">
            Short description (optional)

            <textarea
              value={form.description}
              onChange={(e) =>
                setForm({
                  ...form,
                  description: e.target.value
                })
              }
              rows={2}
              placeholder="A short description for trainees"
            />
          </label>

        </div>

        <div className="form-actions">

          <button
            className="primary-btn"
            disabled={busy}
          >
            {busy
              ? "Saving..."
              : editing
              ? "Save changes"
              : "Add video"}
          </button>

          {editing && (
            <button
              type="button"
              className="secondary-btn"
              onClick={() => {
                setEditing(null);
                setForm(blank);
              }}
            >
              Cancel edit
            </button>
          )}

        </div>

        {message && (
          <p className="form-message">
            {message}
          </p>
        )}

      </form>

      {/* Existing Videos */}
      <section className="admin-list">

        <div className="list-title">
          <h2>Existing videos</h2>
          <span>{videos.length} total</span>
        </div>

        {videos.length === 0 ? (
          <div className="admin-empty">
            <p className="muted">
              No videos have been added yet. Use the form above to add the
              first lesson.
            </p>
          </div>
        ) : (
          videos.map((v) => (

            <div className="admin-video" key={v.id}>

              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={v.thumbnail_url}
                alt=""
                className="admin-thumb"
              />

              <div className="admin-video-text">
                <strong>{v.title}</strong>

                <p>
                  <span className="part-badge">
                    {PARTS[v.part_number - 1]?.label}
                  </span>
                  {v.description || "No description"}
                </p>
              </div>

              <div className="row-actions">
                <button
                  className="text-btn"
                  onClick={() => editVideo(v)}
                >
                  Edit
                </button>

                <button
                  className="text-btn danger"
                  onClick={() => deleteVideo(v.id)}
                >
                  Delete
                </button>
              </div>

            </div>

          ))
        )}

      </section>

    </main>
  );
}
