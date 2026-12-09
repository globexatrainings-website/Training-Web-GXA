"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { PasswordField } from "@/components/PasswordField";
import { supabase, supabaseConfigured } from "@/lib/supabase";

export default function LoginPage() {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();

    if (!supabase) {
      setError(
        "Login is not configured. Please contact the administrator."
      );
      return;
    }

    setBusy(true);
    setError("");

    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    if (error) {
      setError(
        "Login failed. Check your email and password, or contact the administrator."
      );
      setBusy(false);
      return;
    }

    router.replace("/");
    router.refresh();
  }

  return (
    <main className="login-page">
      <div className="login-layout">

        <aside className="login-aside">
          <span className="wordmark">
            <i aria-hidden="true"></i>
            GLOBEXA IMMIGRATION
          </span>

          <p className="eyebrow">GXA TRAININGS</p>
          <h2>Your training, all in one calm place.</h2>
          <p>
            Settle in with the full library of recorded sessions, organised
            into clear parts so you can pick up exactly where you left off.
          </p>

          <ul className="login-points">
            <li>Clear parts that keep every lesson in order</li>
            <li>Search any part in seconds</li>
            <li>Watch on desktop, tablet or phone</li>
          </ul>

          <p className="login-aside-foot">
            Confidential learning material · For registered trainees only
          </p>
        </aside>

        <div className="login-panel">
          <form className="portal-login-card" onSubmit={submit}>

            {/* Globexa Short Logo */}
            <div className="login-brand">
              <img
                src="/Globexa_logo%20-%20Copy%20-%20Copy.png"
                alt="Globexa Logo"
              />
            </div>

            <p className="eyebrow">TRAINEE ACCESS</p>

            <h1>Trainee Login</h1>

            <p className="login-subtitle">
              Sign in with the email address and password provided to you.
            </p>

            <label htmlFor="trainee-email">
              Email address
            </label>

            <input
              id="trainee-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="username"
              required
            />

            <PasswordField
              id="trainee-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />

            <button
              className="primary-btn"
              type="submit"
              disabled={busy || !supabaseConfigured}
            >
              {busy ? "Signing in..." : "Log in to training"}
            </button>

            {!supabaseConfigured && (
              <p className="login-error">
                The website administrator has not configured Supabase.
              </p>
            )}

            {error && (
              <p className="login-error">
                {error}
              </p>
            )}

          </form>

          <p className="login-footer">
            Registered trainees only · Contact the administrator for access
          </p>
        </div>

      </div>
    </main>
  );
}
