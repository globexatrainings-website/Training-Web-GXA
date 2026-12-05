"use client";

import React, { useState } from "react";
import { supabase } from "@/lib/supabase";

export interface QuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation?: string;
  timestampSec?: number;
}

interface QuizPanelProps {
  videoId: string;
  questions: QuizQuestion[];
  variant?: "sidebar" | "below";
  onJumpToSecond?: (seconds: number) => void;
}

function formatTime(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export function QuizPanel({
  videoId,
  questions,
  variant = "below",
  onJumpToSecond,
}: QuizPanelProps) {
  const [traineeName, setTraineeName] = useState("");
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, number>>({});
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const score = questions.reduce(
    (acc, q) => (selectedAnswers[q.id] === q.correctIndex ? acc + 1 : acc),
    0
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!traineeName.trim()) {
      setStatusMessage("Please enter your name before submitting.");
      return;
    }

    if (!supabase) {
      setStatusMessage("Quiz saving is unavailable (Supabase not configured).");
      return;
    }

    setSaving(true);
    setStatusMessage(null);

    const { error } = await supabase.from("quiz_results").insert({
      video_id: videoId,
      trainee_name: traineeName.trim(),
      score,
      total_questions: questions.length,
      answers: selectedAnswers,
    });

    setSaving(false);
    if (error) {
      setStatusMessage("Could not save quiz result. Check Supabase policies.");
    } else {
      setSubmitted(true);
      setStatusMessage(`Recorded! Score: ${score}/${questions.length}`);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className={`quiz-panel${variant === "sidebar" ? " is-sidebar" : ""}`}
    >
      <div className="quiz-head">
        <h3>{variant === "sidebar" ? "Live sidebar quiz" : "Video assessment quiz"}</h3>
        <span className="quiz-count">{questions.length} questions</span>
      </div>

      <label className="quiz-name">
        <span className="sr-only">Your name</span>
        <input
          type="text"
          placeholder="Your name (required to record score)"
          value={traineeName}
          onChange={(e) => setTraineeName(e.target.value)}
        />
      </label>

      <ol className="quiz-list">
        {questions.map((q, idx) => (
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
                  <span className="quiz-time">{formatTime(q.timestampSec)}</span>
                ))}
            </div>

            <div className="quiz-options">
              {q.options.map((opt, optIdx) => (
                <label
                  key={optIdx}
                  className={`quiz-option${
                    selectedAnswers[q.id] === optIdx ? " is-selected" : ""
                  }`}
                >
                  <input
                    type="radio"
                    name={`${variant}-${q.id}`}
                    checked={selectedAnswers[q.id] === optIdx}
                    onChange={() =>
                      setSelectedAnswers((prev) => ({ ...prev, [q.id]: optIdx }))
                    }
                  />
                  <span>{opt}</span>
                </label>
              ))}
            </div>

            {submitted && q.explanation && (
              <p className="quiz-explanation">{q.explanation}</p>
            )}
          </li>
        ))}
      </ol>

      <div className="quiz-actions">
        <button type="submit" className="primary-btn" disabled={saving}>
          {saving ? "Saving…" : "Submit & record result"}
        </button>
        {statusMessage && <span className="quiz-status">{statusMessage}</span>}
      </div>
    </form>
  );
}
