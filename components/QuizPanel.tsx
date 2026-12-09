"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type QuizQuestion = {
  id: string;
  question: string;
  options: string[];
  timestampSec?: number;
};

type QuizReview = {
  id: string;
  correctIndex: number;
  chosen: number | null;
  correct: boolean;
  explanation: string | null;
};

type QuizResult = {
  score: number;
  total: number;
  review: QuizReview[];
};

interface QuizPanelProps {
  videoId: string;
  variant?: "sidebar" | "below";
  onJumpToSecond?: (seconds: number) => void;
}

function formatTime(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

async function sessionToken() {
  if (!supabase) return null;

  const { data } = await supabase.auth.getSession();

  return data.session?.access_token ?? null;
}

export function QuizPanel({
  videoId,
  variant = "below",
  onJumpToSecond,
}: QuizPanelProps) {
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [result, setResult] = useState<QuizResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Questions arrive without correctIndex; the server grades the attempt and
  // returns the review. Nothing in the browser can score itself.
  const loadQuestions = useCallback(async () => {
    setLoading(true);
    setResult(null);
    setAnswers({});
    setStatusMessage(null);

    const token = await sessionToken();

    if (!token) {
      setStatusMessage("Sign in to take this quiz.");
      setLoading(false);
      return;
    }

    const res = await fetch(
      `/api/quiz/attempt?videoId=${encodeURIComponent(videoId)}`,
      { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }
    );

    const payload = await res.json().catch(() => ({}));

    if (!res.ok) {
      setStatusMessage(payload?.error ?? "This quiz could not be loaded.");
      setLoading(false);
      return;
    }

    setQuestions(Array.isArray(payload.questions) ? payload.questions : []);
    setLoading(false);
  }, [videoId]);

  useEffect(() => {
    loadQuestions();
  }, [loadQuestions]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();

    if (Object.keys(answers).length < questions.length) {
      setStatusMessage("Answer every question before submitting.");
      return;
    }

    const token = await sessionToken();

    if (!token) {
      setStatusMessage("Your session expired. Sign in again.");
      return;
    }

    setSaving(true);
    setStatusMessage(null);

    const res = await fetch("/api/quiz/attempt", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ videoId, answers }),
    });

    const payload = await res.json().catch(() => ({}));

    setSaving(false);

    if (!res.ok) {
      setStatusMessage(payload?.error ?? "The quiz could not be recorded.");
      return;
    }

    setResult(payload as QuizResult);
  }

  function reviewFor(id: string) {
    return result?.review.find((item) => item.id === id) ?? null;
  }

  if (loading) {
    return <p className="quiz-status">Loading the quiz…</p>;
  }

  if (!questions.length) {
    return (
      <p className="quiz-status">
        {statusMessage ?? "This lesson has no quiz yet."}
      </p>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className={`quiz-panel${variant === "sidebar" ? " is-sidebar" : ""}`}
    >
      <div className="quiz-head">
        <h3>
          {variant === "sidebar" ? "Live sidebar quiz" : "Video assessment quiz"}
        </h3>
        <span className="quiz-count">{questions.length} questions</span>
      </div>

      {result && (
        <p className="quiz-status">
          Recorded: {result.score} / {result.total}
        </p>
      )}

      <ol className="quiz-list">
        {questions.map((q, idx) => {
          const review = reviewFor(q.id);

          return (
            <li key={q.id} className="quiz-question">
              <div className="quiz-question-head">
                <p>
                  {idx + 1}. {q.question}
                </p>

                {typeof q.timestampSec === "number" &&
                  (onJumpToSecond ? (
                    <button
                      type="button"
                      className="quiz-time"
                      onClick={() => onJumpToSecond(q.timestampSec!)}
                    >
                      {formatTime(q.timestampSec)}
                    </button>
                  ) : (
                    <span className="quiz-time">
                      {formatTime(q.timestampSec)}
                    </span>
                  ))}
              </div>

              <div className="quiz-options">
                {q.options.map((option, optionIndex) => {
                  const mark = review
                    ? optionIndex === review.correctIndex
                      ? " is-correct"
                      : optionIndex === review.chosen
                        ? " is-wrong"
                        : ""
                    : "";

                  return (
                    <label
                      key={optionIndex}
                      className={`quiz-option${
                        answers[q.id] === optionIndex ? " is-selected" : ""
                      }${mark}`}
                    >
                      <input
                        type="radio"
                        name={`${variant}-${q.id}`}
                        checked={answers[q.id] === optionIndex}
                        disabled={Boolean(result)}
                        onChange={() =>
                          setAnswers((prev) => ({
                            ...prev,
                            [q.id]: optionIndex,
                          }))
                        }
                      />
                      <span>{option}</span>
                    </label>
                  );
                })}
              </div>

              {review?.explanation && (
                <p className="quiz-explanation">{review.explanation}</p>
              )}
            </li>
          );
        })}
      </ol>

      <div className="quiz-actions">
        {result ? (
          <button type="button" className="secondary-btn" onClick={loadQuestions}>
            Try again
          </button>
        ) : (
          <button type="submit" className="primary-btn" disabled={saving}>
            {saving ? "Saving…" : "Submit & record result"}
          </button>
        )}

        {statusMessage && <span className="quiz-status">{statusMessage}</span>}
      </div>
    </form>
  );
}
