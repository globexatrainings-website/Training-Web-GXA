"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ThumbImage } from "@/components/ThumbImage";
import { PasswordField } from "@/components/PasswordField";
import { supabase, supabaseConfigured } from "@/lib/supabase";
import {
  COUNTRIES,
  PARTS,
  PIPELINES,
  TrainingVideo,
  VISA_TYPES,
  partLabel,
  pipelineLabel,
} from "@/lib/types";

type TraineeAccount = {
  id: string;
  email: string | null;
  last_sign_in_at: string | null;
};

type TraineeProgress = {
  user_id: string;
  watched: number;
  last: string;
};

type BrokenLink = {
  videoId: string;
  title: string;
  kind: string;
  url: string;
  reason: string;
};

const CHECK_LABELS: Record<string, string> = {
  thumbnail: "Thumbnail",
  video: "Video",
  resources: "Resources"
};

const blank = {
  title: "",
  description: "",
  part_number: 1,
  pipeline: "common",
  position: "",
  country: "",
  visa_type: "",
  video_url: "",
  thumbnail_url: "",
  resources_url: ""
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
  const [quizCounts, setQuizCounts] = useState<Record<string, number>>({});
  const [quizBusyId, setQuizBusyId] = useState<string | null>(null);
  const [transcript, setTranscript] = useState("");
  const [adminUserId, setAdminUserId] = useState<string | null>(null);

  // Bulk tagging for the lessons added before the filters existed
  const [bulkIds, setBulkIds] = useState<string[]>([]);
  const [bulkPipeline, setBulkPipeline] = useState("");
  const [bulkCountry, setBulkCountry] = useState("");
  const [bulkVisa, setBulkVisa] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);

  // Lesson opens, grouped per trainee account
  const [progressSummary, setProgressSummary] = useState<TraineeProgress[]>([]);
  const [progressReady, setProgressReady] = useState(true);

  // Link checker: tests the thumbnail, video and resources link of every lesson
  const [checkBusy, setCheckBusy] = useState(false);
  const [checkDone, setCheckDone] = useState(0);
  const [checkBroken, setCheckBroken] = useState<BrokenLink[] | null>(null);
  const [checkMessage, setCheckMessage] = useState("");

  // Trainee accounts, driven through the server route
  const [accounts, setAccounts] = useState<TraineeAccount[]>([]);
  const [accountsConfigured, setAccountsConfigured] = useState(true);
  const [accountsMessage, setAccountsMessage] = useState("");
  const [accountEmail, setAccountEmail] = useState("");
  const [accountBusy, setAccountBusy] = useState(false);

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

    setAdminUserId(userData.user.id);

    setIsAdmin(true);

    await loadVideos();
    await loadQuizzes();
    await Promise.all([loadProgress(), loadAccounts()]);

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
      .order("position", { ascending: true, nullsFirst: false })
      .order("created_at");

    if (error) {
      setMessage(error.message);
      return;
    }

    setVideos((data ?? []) as TrainingVideo[]);
  }

  // Load which lessons already have a stored quiz
  async function loadQuizzes() {
    if (!supabase) return;

    const { data, error } = await supabase
      .from("lesson_quizzes")
      .select("video_id, questions");

    if (error) return;

    const next: Record<string, number> = {};

    for (const row of (data ?? []) as {
      video_id: string;
      questions: unknown;
    }[]) {
      next[row.video_id] = Array.isArray(row.questions)
        ? row.questions.length
        : 0;
    }

    setQuizCounts(next);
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

  // Generate a quiz for a lesson and store it for trainees
  async function generateQuizFor(
    video: Pick<
      TrainingVideo,
      "id" | "title" | "description" | "part_number"
    >,
    sourceText: string
  ) {
    if (!supabase || !isAdmin) return false;

    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;

    if (!token) {
      setMessage("Your session expired. Sign in again to build quizzes.");
      return false;
    }

    setQuizBusyId(video.id);
    setMessage("Writing the quiz from the lesson transcript.");

    try {
      const body = new FormData();

      body.set("title", video.title);
      body.set("description", video.description ?? "");
      body.set("part", partLabel(video.part_number));
      body.set("transcript", sourceText);
      body.set("access_token", token);

      const res = await fetch("/api/quiz/for-video", {
        method: "POST",
        body
      });

      const payload = await res.json();

      if (!res.ok) {
        throw new Error(payload?.error ?? "Quiz generation failed.");
      }

      const questions = Array.isArray(payload.questions)
        ? payload.questions
        : [];

      if (!questions.length) {
        throw new Error("No questions were generated from this transcript.");
      }

      const { error } = await supabase
        .from("lesson_quizzes")
        .upsert(
          { video_id: video.id, questions, transcript: sourceText },
          { onConflict: "video_id" }
        );

      if (error) throw new Error(error.message);

      await loadQuizzes();
      setTranscript("");

      setMessage(
        `Quiz ready: ${questions.length} questions for “${video.title}”.`
      );

      return true;
    } catch (err) {
      setMessage(
        err instanceof Error ? err.message : "Quiz generation failed."
      );

      return false;
    } finally {
      setQuizBusyId(null);
    }
  }

  // Add or update video, then build its quiz automatically
  async function saveVideo(e: FormEvent) {
    e.preventDefault();

    if (!supabase || !isAdmin) return;

    const position = form.position === "" ? null : Number(form.position);

    if (position !== null && position < 1) {
      setMessage("Position in part must be 1 or more, or left empty.");
      return;
    }

    const resourcesUrl = form.resources_url.trim();

    if (resourcesUrl && !/^https?:\/\//i.test(resourcesUrl)) {
      setMessage("The resources link must start with http:// or https://.");
      return;
    }

    const wasEditing = Boolean(editing);
    const existingQuiz = editing ? quizCounts[editing] ?? 0 : 0;

    setBusy(true);
    setMessage("");

    const payload = {
      ...form,
      description: form.description || null,
      country: form.country || null,
      visa_type: form.visa_type || null,
      resources_url: resourcesUrl || null,
      position
    };

    const result = editing
      ? await supabase
          .from("training_videos")
          .update(payload)
          .eq("id", editing)
          .select()
          .single()
      : await supabase
          .from("training_videos")
          .insert(payload)
          .select()
          .single();

    setBusy(false);

    if (result.error) {
      setMessage(result.error.message);
      return;
    }

    const saved = result.data as TrainingVideo | null;

    setForm(blank);
    setEditing(null);

    await loadVideos();

    if (wasEditing && existingQuiz > 0) {
      setMessage("Video updated. Its existing quiz was kept.");
      return;
    }

    if (!saved) {
      setMessage("Video saved.");
      return;
    }

    if (!transcript.trim()) {
      setMessage(
        "Video saved. Paste its transcript in the form, then use “Generate quiz” on the lesson below."
      );
      return;
    }

    const generated = await generateQuizFor(saved, transcript);

    if (!generated) {
      setMessage(
        "Video saved, but the quiz could not be generated. Use “Generate quiz” on the lesson below to try again."
      );
    }
  }

  // Rebuild a quiz, reusing the transcript already saved with the lesson
  async function rebuildQuiz(video: TrainingVideo) {
    if (!supabase || !isAdmin) return;

    let text = transcript.trim();

    if (!text) {
      const { data } = await supabase
        .from("lesson_quizzes")
        .select("transcript")
        .eq("video_id", video.id)
        .maybeSingle();

      text = ((data?.transcript as string | null) ?? "").trim();

      if (!text) {
        setMessage(
          `No transcript is saved for “${video.title}”. Paste its transcript in the form, then generate the quiz.`
        );
        return;
      }
    }

    await generateQuizFor(video, text);
  }

  // Bulk tagging: the country and visa filters only return a lesson once it
  // carries both values.
  function toggleBulk(id: string) {
    setBulkIds((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id]
    );
  }

  async function applyBulkTags() {
    if (!supabase || !isAdmin) return;

    if (!bulkIds.length) {
      setMessage("Tick at least one lesson to tag.");
      return;
    }

    const payload: {
      pipeline?: string;
      country?: string;
      visa_type?: string;
    } = {};

    if (bulkPipeline) payload.pipeline = bulkPipeline;
    if (bulkCountry) payload.country = bulkCountry;
    if (bulkVisa) payload.visa_type = bulkVisa;

    if (!Object.keys(payload).length) {
      setMessage("Choose a pipeline, country or visa type to apply.");
      return;
    }

    setBulkBusy(true);
    setMessage("");

    const { error } = await supabase
      .from("training_videos")
      .update(payload)
      .in("id", bulkIds);

    setBulkBusy(false);

    if (error) {
      setMessage(error.message);
      return;
    }

    setMessage(
      `Tagged ${bulkIds.length} lesson${bulkIds.length === 1 ? "" : "s"}.`
    );

    setBulkIds([]);

    await loadVideos();
  }

  // Completion view: one row per trainee account
  async function loadProgress() {
    if (!supabase) return;

    const { data, error } = await supabase
      .from("lesson_progress")
      .select("user_id, watched_at")
      .order("watched_at", { ascending: false });

    if (error) {
      setProgressReady(false);
      setProgressSummary([]);
      return;
    }

    const byTrainee = new Map<string, TraineeProgress>();

    for (const row of (data ?? []) as { user_id: string; watched_at: string }[]) {
      const current = byTrainee.get(row.user_id);

      if (!current) {
        byTrainee.set(row.user_id, {
          user_id: row.user_id,
          watched: 1,
          last: row.watched_at
        });

        continue;
      }

      current.watched += 1;

      if (row.watched_at > current.last) current.last = row.watched_at;
    }

    setProgressReady(true);
    setProgressSummary(
      [...byTrainee.values()].sort((a, b) => b.watched - a.watched)
    );
  }

  function completion(watched: number) {
    if (!videos.length) return 0;

    return Math.round((Math.min(watched, videos.length) / videos.length) * 100);
  }

  function traineeLabel(userId: string) {
    return (
      accounts.find((account) => account.id === userId)?.email ??
      `${userId.slice(0, 8)}…`
    );
  }

  // Trainee accounts are handled by a server route that holds the service key.
  async function callAccounts(
    action: "list" | "invite" | "reset" | "revoke",
    extra: Record<string, string> = {}
  ) {
    if (!supabase) throw new Error("Supabase is not configured.");

    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;

    if (!token) throw new Error("Your session expired. Sign in again.");

    const res = await fetch("/api/admin/trainees", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ action, ...extra })
    });

    const payload = await res.json().catch(() => ({}));

    if (!res.ok) {
      throw Object.assign(new Error(payload?.error ?? "The request failed."), {
        status: res.status
      });
    }

    return payload as { accounts?: TraineeAccount[]; message?: string };
  }

  async function loadAccounts() {
    if (!supabase) return;

    try {
      const payload = await callAccounts("list");

      setAccounts(payload.accounts ?? []);
      setAccountsConfigured(true);
    } catch (err) {
      const status = (err as { status?: number }).status;

      setAccounts([]);
      setAccountsConfigured(status !== 503);
      setAccountsMessage(
        err instanceof Error ? err.message : "Accounts could not be loaded."
      );
    }
  }

  async function inviteAccount(e: FormEvent) {
    e.preventDefault();

    if (!isAdmin) return;

    setAccountBusy(true);
    setAccountsMessage("");

    try {
      const payload = await callAccounts("invite", {
        email: accountEmail.trim()
      });

      setAccountEmail("");
      setAccountsMessage(
        payload.message ?? `Invitation sent to ${accountEmail.trim()}.`
      );

      await loadAccounts();
    } catch (err) {
      setAccountsMessage(
        err instanceof Error ? err.message : "The invitation was not sent."
      );
    } finally {
      setAccountBusy(false);
    }
  }

  async function sendReset(email: string) {
    setAccountBusy(true);
    setAccountsMessage("");

    try {
      const payload = await callAccounts("reset", { email });

      setAccountsMessage(payload.message ?? `Reset email sent to ${email}.`);
    } catch (err) {
      setAccountsMessage(
        err instanceof Error ? err.message : "The reset email was not sent."
      );
    } finally {
      setAccountBusy(false);
    }
  }

  async function revokeAccount(account: TraineeAccount) {
    const label = account.email ?? account.id;

    if (!window.confirm(`Remove access for ${label}? Their account is deleted.`)) {
      return;
    }

    setAccountBusy(true);
    setAccountsMessage("");

    try {
      await callAccounts("revoke", { userId: account.id });

      setAccountsMessage(`${label} no longer has access.`);

      await loadAccounts();
    } catch (err) {
      setAccountsMessage(
        err instanceof Error ? err.message : "The account was not removed."
      );
    } finally {
      setAccountBusy(false);
    }
  }

  // Edit video
  function editVideo(v: TrainingVideo) {
    if (!isAdmin) return;

    setEditing(v.id);

    setForm({
      title: v.title,
      description: v.description ?? "",
      part_number: v.part_number,
      pipeline: v.pipeline ?? "common",
      position: v.position?.toString() ?? "",
      country: v.country ?? "",
      visa_type: v.visa_type ?? "",
      video_url: v.video_url,
      thumbnail_url: v.thumbnail_url,
      resources_url: v.resources_url ?? ""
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

  // The browser cannot read the status of cross-site requests, so the server
  // checks each lesson. Four lessons run at a time to stay inside the limit
  // of one server request.
  async function checkAllLinks() {
    if (!supabase || !isAdmin || checkBusy) return;

    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;

    if (!token) {
      setCheckMessage("Your session expired. Sign in again to check links.");
      return;
    }

    setCheckBusy(true);
    setCheckMessage("");
    setCheckBroken(null);
    setCheckDone(0);

    const broken: BrokenLink[] = [];
    let next = 0;
    let failure = "";

    async function worker() {
      while (!failure && next < videos.length) {
        const video = videos[next++];

        try {
          const res = await fetch("/api/admin/check-links", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`
            },
            body: JSON.stringify({
              thumbnail_url: video.thumbnail_url,
              video_url: video.video_url,
              resources_url: video.resources_url
            })
          });

          const payload = await res.json().catch(() => ({}));

          if (!res.ok) {
            throw new Error(payload?.error ?? "The link check failed.");
          }

          const checks = (payload.checks ?? []) as {
            kind: string;
            url: string;
            ok: boolean;
            reason?: string;
          }[];

          for (const check of checks) {
            if (check.ok) continue;

            broken.push({
              videoId: video.id,
              title: video.title,
              kind: check.kind,
              url: check.url,
              reason: check.reason ?? ""
            });
          }
        } catch (err) {
          failure =
            err instanceof Error ? err.message : "The link check failed.";
          break;
        }

        setCheckDone((count) => count + 1);
      }
    }

    const workers = Math.min(4, videos.length);

    await Promise.all(Array.from({ length: workers }, () => worker()));

    setCheckBusy(false);
    setCheckBroken(broken);
    setCheckMessage(failure ? `The check stopped early: ${failure}` : "");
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

  const untaggedIds = useMemo(
    () => videos.filter((v) => !v.country || !v.visa_type).map((v) => v.id),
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

          <PasswordField
            id="admin-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />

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
          A part has no lesson limit. Its lessons show in part order, then by
          position, then by upload date. Make sure the Drive video and thumbnail
          are shared so trainees can view them.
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
            Pipeline

            <select
              value={form.pipeline}
              onChange={(e) =>
                setForm({
                  ...form,
                  pipeline: e.target.value
                })
              }
            >
              {PIPELINES.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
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

          <label>
            Country

            <select
              value={form.country}
              onChange={(e) =>
                setForm({
                  ...form,
                  country: e.target.value
                })
              }
            >
              <option value="">Not set</option>
              {COUNTRIES.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>

          <label>
            Visa type

            <select
              value={form.visa_type}
              onChange={(e) =>
                setForm({
                  ...form,
                  visa_type: e.target.value
                })
              }
            >
              <option value="">Not set</option>
              {VISA_TYPES.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>

          <label>
            Position in part (optional)

            <input
              inputMode="numeric"
              value={form.position}
              onChange={(e) =>
                setForm({
                  ...form,
                  position: e.target.value.replace(/\D/g, "")
                })
              }
              placeholder="e.g. 3"
            />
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
            Resources link (optional)

            <input
              type="url"
              value={form.resources_url}
              onChange={(e) =>
                setForm({
                  ...form,
                  resources_url: e.target.value
                })
              }
              placeholder="https://drive.google.com/file/d/..."
            />

            <span className="hint">
              A PDF, checklist or folder that trainees can open under the
              video. Share it in Drive as Anyone with the link, Viewer.
            </span>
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

          <label className="wide">
            Lesson transcript

            <textarea
              value={transcript}
              onChange={(e) => setTranscript(e.target.value)}
              rows={7}
              placeholder="Paste the transcript of this lesson"
            />

            <span className="hint">
              Transcribe the video in your transcription platform and paste the
              text here. It is saved with the lesson, so rebuilding a quiz later
              does not need it again, and a 1-2 hour lesson generates in
              seconds.
            </span>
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

      {/* Bulk tagging for the existing library */}
      <section className="editor-card">

        <h2>Tag lessons in bulk</h2>

        <p className="hint">
          Use bulk tagging to move lessons between the HR, Finance, Visa,
          Marketing, Sales and Common for all pipelines, or to set the country
          and visa type. Tick
          the lessons that belong together, choose the values, then apply them
          in one go. Lessons without a tag are preselected.
        </p>

        <div className="bulk-toolbar">
          <div className="bulk-actions">
            <button
              type="button"
              className="text-btn"
              onClick={() => setBulkIds(untaggedIds)}
            >
              Select untagged ({untaggedIds.length})
            </button>

            <button
              type="button"
              className="text-btn"
              onClick={() => setBulkIds(videos.map((v) => v.id))}
            >
              Select all ({videos.length})
            </button>

            <button
              type="button"
              className="text-btn"
              onClick={() => setBulkIds([])}
            >
              Clear selection
            </button>
          </div>

          <span className="bulk-count">{bulkIds.length} selected</span>
        </div>

        {videos.length === 0 ? (
          <p className="muted">Add a lesson first.</p>
        ) : (
          <div className="bulk-list">
            {videos.map((v) => (
              <label className="bulk-item" key={v.id}>
                <input
                  type="checkbox"
                  checked={bulkIds.includes(v.id)}
                  onChange={() => toggleBulk(v.id)}
                />

                <span className="bulk-item-text">
                  <strong>{v.title}</strong>
                  <small>
                    {pipelineLabel(v.pipeline)}
                    {" · "}
                    {partLabel(v.part_number)}
                    {" · "}
                    {v.country ?? "No country"}
                    {" · "}
                    {v.visa_type ?? "No visa type"}
                  </small>
                </span>
              </label>
            ))}
          </div>
        )}

        <div className="form-grid bulk-selects">
          <label>
            Pipeline

            <select
              value={bulkPipeline}
              onChange={(e) => setBulkPipeline(e.target.value)}
            >
              <option value="">Leave unchanged</option>
              {PIPELINES.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>

          <label>
            Country

            <select
              value={bulkCountry}
              onChange={(e) => setBulkCountry(e.target.value)}
            >
              <option value="">Leave unchanged</option>
              {COUNTRIES.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>

          <label>
            Visa type

            <select
              value={bulkVisa}
              onChange={(e) => setBulkVisa(e.target.value)}
            >
              <option value="">Leave unchanged</option>
              {VISA_TYPES.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="form-actions">
          <button
            type="button"
            className="primary-btn"
            onClick={applyBulkTags}
            disabled={bulkBusy || !bulkIds.length}
          >
            {bulkBusy
              ? "Tagging..."
              : `Apply to ${bulkIds.length} lesson${
                  bulkIds.length === 1 ? "" : "s"
                }`}
          </button>
        </div>

      </section>

      {/* Completion view per trainee account */}
      <section className="admin-list progress-card">

        <div className="list-title">
          <h2>Trainee progress</h2>
          <span>
            {progressSummary.length} trainee
            {progressSummary.length === 1 ? "" : "s"}
          </span>
        </div>

        {!progressReady ? (
          <div className="admin-empty">
            <p className="muted">
              Progress is not available yet. Run
              supabase/progress-migration.sql in the Supabase SQL editor, then
              reload this page.
            </p>
          </div>
        ) : progressSummary.length === 0 ? (
          <div className="admin-empty">
            <p className="muted">
              No lesson has been opened by a signed-in trainee yet.
            </p>
          </div>
        ) : (
          <div
            className="progress-table"
            role="table"
            aria-label="Trainee progress"
          >
            <div className="progress-row progress-head" role="row">
              <span role="columnheader">Trainee</span>
              <span role="columnheader">Lessons</span>
              <span role="columnheader">Library</span>
              <span role="columnheader">Last activity</span>
            </div>

            {progressSummary.map((trainee) => (
              <div className="progress-row" role="row" key={trainee.user_id}>
                <span role="cell">{traineeLabel(trainee.user_id)}</span>
                <span role="cell">
                  {trainee.watched} / {videos.length}
                </span>
                <span role="cell">
                  <span className="progress-bar" aria-hidden="true">
                    <i style={{ width: `${completion(trainee.watched)}%` }}></i>
                  </span>
                  {completion(trainee.watched)}%
                </span>
                <span role="cell">
                  {new Date(trainee.last).toLocaleDateString()}
                </span>
              </div>
            ))}
          </div>
        )}

      </section>

      {/* Trainee accounts */}
      <section className="editor-card">

        <h2>Trainee accounts</h2>

        <p className="hint">
          Send an invitation, send a password reset link, or remove access.
          These actions use the Supabase service-role key on the server, never
          in the browser.
        </p>

        {!accountsConfigured ? (
          <div className="notice">
            <p>
              Account management is not configured. Add
              SUPABASE_SERVICE_ROLE_KEY to the server environment, then reload
              this page.
            </p>
          </div>
        ) : (
          <form className="form-grid" onSubmit={inviteAccount}>
            <label className="wide">
              Trainee email

              <input
                type="email"
                value={accountEmail}
                onChange={(e) => setAccountEmail(e.target.value)}
                placeholder="trainee@example.com"
                autoComplete="off"
                required
              />
            </label>

            <div className="form-actions wide">
              <button className="primary-btn" disabled={accountBusy}>
                {accountBusy ? "Working..." : "Send invitation"}
              </button>
            </div>
          </form>
        )}

        {accountsMessage && (
          <p className="form-message">{accountsMessage}</p>
        )}

        {accountsConfigured && accounts.length > 0 && (
          <div className="account-list">
            {accounts.map((account) => (
              <div className="account-row" key={account.id}>
                <span className="account-email">
                  <strong>{account.email ?? account.id}</strong>
                  <small>
                    {account.last_sign_in_at
                      ? `Last signed in ${new Date(
                          account.last_sign_in_at
                        ).toLocaleDateString()}`
                      : "Never signed in"}
                    {account.id === adminUserId ? " · Administrator" : ""}
                  </small>
                </span>

                <div className="row-actions">
                  <button
                    type="button"
                    className="text-btn"
                    disabled={accountBusy || !account.email}
                    onClick={() => account.email && sendReset(account.email)}
                  >
                    Send reset link
                  </button>

                  <button
                    type="button"
                    className="text-btn danger"
                    disabled={accountBusy || account.id === adminUserId}
                    onClick={() => revokeAccount(account)}
                  >
                    Revoke
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

      </section>

      {/* Link checker */}
      <section className="editor-card">

        <h2>Check lesson links</h2>

        <p className="hint">
          Tests the thumbnail, video and resources link of every lesson. A
          broken link usually means the Drive file is not shared as Anyone with
          the link, Viewer.
        </p>

        <div className="check-toolbar">
          <button
            type="button"
            className="primary-btn"
            onClick={checkAllLinks}
            disabled={checkBusy || videos.length === 0}
          >
            {checkBusy
              ? `Checking ${checkDone} of ${videos.length}...`
              : "Check all links"}
          </button>

          {checkBusy && (
            <span className="check-progress" aria-hidden="true">
              <i
                style={{
                  width: `${
                    videos.length
                      ? Math.round((checkDone / videos.length) * 100)
                      : 0
                  }%`
                }}
              ></i>
            </span>
          )}
        </div>

        {checkMessage && <p className="form-message">{checkMessage}</p>}

        {checkBroken && !checkBusy && !checkMessage && checkBroken.length === 0 && (
          <p className="check-ok">
            All thumbnail, video and resources links work.
          </p>
        )}

        {checkBroken && checkBroken.length > 0 && (
          <>
            <p className="check-count">
              {checkBroken.length} broken link
              {checkBroken.length === 1 ? "" : "s"}:
            </p>

            <div className="check-list">
              {checkBroken.map((item, index) => (
                <div
                  className="check-row"
                  key={`${item.videoId}-${item.kind}-${index}`}
                >
                  <div className="check-text">
                    <strong>{item.title}</strong>
                    <small>
                      {CHECK_LABELS[item.kind] ?? item.kind} · {item.reason}
                    </small>
                    {item.url && (
                      <small className="check-url">{item.url}</small>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

      </section>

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

              <ThumbImage
                thumbnailUrl={v.thumbnail_url}
                videoUrl={v.video_url}
                className="admin-thumb"
              />

              <div className="admin-video-text">
                <strong>{v.title}</strong>

                <p>
                  <span className="part-badge">
                    {pipelineLabel(v.pipeline)} · {partLabel(v.part_number)}
                  </span>
                  {quizCounts[v.id] ? (
                    <span className="quiz-badge">
                      {quizCounts[v.id]} quiz questions
                    </span>
                  ) : (
                    <span className="quiz-badge is-missing">No quiz yet</span>
                  )}
                  {v.description || "No description"}
                </p>
              </div>

              <div className="row-actions">
                <button
                  className="text-btn"
                  onClick={() => rebuildQuiz(v)}
                  disabled={quizBusyId === v.id}
                >
                  {quizBusyId === v.id
                    ? "Building quiz..."
                    : quizCounts[v.id]
                    ? "Rebuild quiz"
                    : "Generate quiz"}
                </button>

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
