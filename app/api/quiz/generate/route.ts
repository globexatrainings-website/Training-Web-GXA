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
  variant: "sidebar" | "below";
  onJumpToSecond?: (seconds: number) => void;
}

export function QuizPanel({
  videoId,
  questions,
  variant,
  onJumpToSecond,
}: QuizPanelProps) {
  const [traineeName, setTraineeName] = useState("");
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, number>>({});
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  if (!questions.length) {
    return (
      <div className="rounded-xl border p-4 text-sm text-gray-500">
        No quiz generated for this video yet.
      </div>
    );
  }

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

    const client = supabase;
    if (!client) {
      setStatusMessage("Supabase client is not configured.");
      return;
    }

    setSaving(true);
    setStatusMessage(null);

    const { error } = await client.from("quiz_results").insert({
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
      className={`rounded-xl border bg-white p-4 shadow-sm ${
        variant === "sidebar" ? "max-h-[75vh] overflow-y-auto" : "mt-4"
      }`}
    >
      <div className="mb-3 flex items-center justify-between">
        <h3 className="font-semibold text-base">
          {variant === "sidebar" ? "Live Sidebar Quiz" : "Video Assessment Quiz"}
        </h3>
        <span className="text-xs text-gray-500">{questions.length} Questions</span>
      </div>

      <input
        type="text"
        placeholder="Your name (required to record score)"
        value={traineeName}
        onChange={(e) => setTraineeName(e.target.value)}
        className="mb-4 w-full rounded-lg border px-3 py-2 text-sm"
      />

      <div className="space-y-4">
        {questions.map((q, idx) => (
          <div key={q.id} className="rounded-lg border p-3">
            <div className="mb-2 flex items-start justify-between gap-2">
              <p className="text-sm font-medium">
                {idx + 1}. {q.question}
              </p>
              {typeof q.timestampSec === "number" && onJumpToSecond && (
                <button
                  type="button"
                  onClick={() => onJumpToSecond(q.timestampSec!)}
                  className="shrink-0 rounded bg-gray-100 px-2 py-0.5 text-xs text-blue-600 hover:bg-gray-200"
                >
                  {Math.floor(q.timestampSec / 60)}:
                  {String(q.timestampSec % 60).padStart(2, "0")}
                </button>
              )}
            </div>

            <div className="space-y-1.5">
              {q.options.map((opt, optIdx) => (
                <label
                  key={optIdx}
                  className="flex cursor-pointer items-center gap-2 text-sm"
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
              <p className="mt-2 rounded bg-gray-50 p-2 text-xs text-gray-600">
                {q.explanation}
              </p>
            )}
          </div>
        ))}
      </div>

      <div className="mt-4 flex items-center justify-between gap-3">
        <button
          type="submit"
          disabled={saving}
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {saving ? "Saving..." : "Submit & Record Result"}
        </button>
        {statusMessage && <span className="text-xs font-medium">{statusMessage}</span>}
      </div>
    </form>
  );
}
