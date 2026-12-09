import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

type StoredQuestion = {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation?: string;
  timestampSec?: number;
};

function makeClient(key: string | undefined) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;

  if (!url || !key) return null;

  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function bearerToken(request: NextRequest) {
  return (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
}

async function signedInUser(token: string) {
  const client = makeClient(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

  if (!client || !token) return null;

  const { data, error } = await client.auth.getUser(token);

  return error ? null : data.user;
}

// Questions are read with the service role because lesson_quizzes is closed to
// trainees; only id, text and options leave the server before submission.
async function storedQuestions(videoId: string) {
  const admin = makeClient(process.env.SUPABASE_SERVICE_ROLE_KEY);

  if (!admin) return { error: "Quiz is not configured.", status: 503 } as const;

  const { data, error } = await admin
    .from("lesson_quizzes")
    .select("questions")
    .eq("video_id", videoId)
    .maybeSingle();

  if (error) {
    return { error: "The quiz could not be loaded.", status: 502 } as const;
  }

  const questions = Array.isArray(data?.questions)
    ? (data.questions as StoredQuestion[])
    : [];

  if (!questions.length) {
    return { error: "This lesson has no quiz yet.", status: 404 } as const;
  }

  return { admin, questions } as const;
}

const NO_STORE = { "Cache-Control": "no-store" } as const;

export async function GET(request: NextRequest) {
  const user = await signedInUser(bearerToken(request));

  if (!user) {
    return NextResponse.json(
      { error: "Sign in to take this quiz." },
      { status: 401 }
    );
  }

  const videoId = new URL(request.url).searchParams.get("videoId") ?? "";

  if (!videoId) {
    return NextResponse.json({ error: "Choose a lesson." }, { status: 400 });
  }

  const quiz = await storedQuestions(videoId);

  if ("error" in quiz) {
    return NextResponse.json({ error: quiz.error }, { status: quiz.status });
  }

  return NextResponse.json(
    {
      questions: quiz.questions.map(
        ({ id, question, options, timestampSec }) => ({
          id,
          question,
          options,
          timestampSec,
        })
      ),
    },
    { headers: NO_STORE }
  );
}

export async function POST(request: NextRequest) {
  const user = await signedInUser(bearerToken(request));

  if (!user) {
    return NextResponse.json(
      { error: "Sign in to record a quiz result." },
      { status: 401 }
    );
  }

  let body: { videoId?: string; answers?: unknown };

  try {
    body = (await request.json()) as { videoId?: string; answers?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const videoId = String(body.videoId ?? "");

  if (!videoId) {
    return NextResponse.json({ error: "Choose a lesson." }, { status: 400 });
  }

  const quiz = await storedQuestions(videoId);

  if ("error" in quiz) {
    return NextResponse.json({ error: quiz.error }, { status: quiz.status });
  }

  const submitted = (body.answers ?? {}) as Record<string, unknown>;
  const answers: Record<string, number> = {};

  for (const [id, value] of Object.entries(submitted)) {
    if (Number.isInteger(value) && (value as number) >= 0) {
      answers[id] = value as number;
    }
  }

  // The score is computed here, against the stored quiz, never by the client.
  const review = quiz.questions.map((question) => {
    const chosen =
      typeof answers[question.id] === "number" ? answers[question.id] : null;

    return {
      id: question.id,
      correctIndex: question.correctIndex,
      chosen,
      correct: chosen === question.correctIndex,
      explanation: question.explanation ?? null,
    };
  });

  const score = review.filter((item) => item.correct).length;
  const name = String(
    user.user_metadata?.full_name ?? user.email ?? "Trainee"
  ).slice(0, 120);

  const { error: saveError } = await quiz.admin.from("quiz_results").insert({
    video_id: videoId,
    user_id: user.id,
    trainee_name: name,
    score,
    total_questions: quiz.questions.length,
    answers,
  });

  if (saveError) {
    console.error("Quiz result was not saved:", saveError.message);

    return NextResponse.json(
      { error: "The result could not be saved." },
      { status: 502 }
    );
  }

  return NextResponse.json(
    { score, total: quiz.questions.length, review },
    { headers: NO_STORE }
  );
}
