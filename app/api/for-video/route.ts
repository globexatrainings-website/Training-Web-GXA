import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { GoogleGenAI, Type } from "@google/genai";

export const runtime = "nodejs";
export const maxDuration = 300;

// The administrator gets the transcript from a transcription platform outside
// the portal and pastes it here. No video ever travels through this function,
// so a 1-2 hour lesson costs nothing extra to process.
const MIN_TRANSCRIPT_CHARS = 300;
const MAX_TRANSCRIPT_CHARS = 400_000;
const QUESTIONS_PER_QUIZ = 5;

async function isPortalAdmin(token: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey || !token) return false;

  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  const { data: userData, error } = await client.auth.getUser(token);

  if (error || !userData.user) return false;

  const { data: adminRecord } = await client
    .from("portal_admins")
    .select("user_id")
    .eq("user_id", userData.user.id)
    .maybeSingle();

  return Boolean(adminRecord);
}

function questionSchema() {
  return {
    type: Type.ARRAY,
    items: {
      type: Type.OBJECT,
      properties: {
        id: { type: Type.STRING },
        question: { type: Type.STRING },
        options: { type: Type.ARRAY, items: { type: Type.STRING } },
        correctIndex: { type: Type.INTEGER },
        explanation: { type: Type.STRING },
        timestampSec: { type: Type.INTEGER },
      },
      required: ["id", "question", "options", "correctIndex"],
    },
  };
}

function transcriptPrompt(
  title: string,
  part: string,
  description: string,
  transcript: string,
  count: number
) {
  const context = [`Lesson title: "${title}"`];

  if (part) context.push(`Training part: ${part}`);
  if (description) context.push(`Lesson description: ${description}`);

  return `${context.join("\n")}

Below is the transcript of this lesson, produced by a transcription service. It may contain filler words, speaker labels and timestamps.

--- TRANSCRIPT START ---
${transcript}
--- TRANSCRIPT END ---

Write ${count} multiple-choice questions that check whether a trainee understood this lesson.

Rules:
- Each question has exactly 4 options and exactly one correct answer.
- "correctIndex" is the 0-based index of the correct option.
- Add a one-sentence "explanation" for the correct answer.
- Give every question a unique short "id" such as "q1".
- Only use facts stated in the transcript. Do not invent numbers, names or procedures.
- Spread the questions across the whole transcript (beginning, middle and end), not only the opening minutes.
- Test understanding rather than exact wording.
- Make the three wrong options plausible but clearly wrong.
- If the transcript contains timestamps, put the second where the answer is discussed in "timestampSec".
- Ignore filler, greetings and off-topic remarks.

Return only the JSON array.`;
}

async function writeQuestions(prompt: string) {
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });

  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash",
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      responseSchema: questionSchema(),
    },
  });

  const parsed = JSON.parse(response.text || "[]");

  return Array.isArray(parsed) ? parsed : [];
}

export async function POST(request: NextRequest) {
  if (!process.env.GEMINI_API_KEY) {
    return NextResponse.json(
      { error: "Quiz generation is not configured (GEMINI_API_KEY is missing)." },
      { status: 500 }
    );
  }

  const form = await request.formData();
  const token = String(form.get("access_token") ?? "");

  if (!(await isPortalAdmin(token))) {
    return NextResponse.json(
      { error: "Administrator access required." },
      { status: 403 }
    );
  }

  const title = String(form.get("title") ?? "").trim() || "Training lesson";
  const part = String(form.get("part") ?? "").trim();
  const description = String(form.get("description") ?? "").trim();
  const transcript = String(form.get("transcript") ?? "")
    .trim()
    .slice(0, MAX_TRANSCRIPT_CHARS);

  if (transcript.length < MIN_TRANSCRIPT_CHARS) {
    return NextResponse.json(
      {
        error:
          "Paste the lesson transcript first. Transcribe the video in your transcription platform, then paste the text here.",
      },
      { status: 400 }
    );
  }

  try {
    const questions = await writeQuestions(
      transcriptPrompt(title, part, description, transcript, QUESTIONS_PER_QUIZ)
    );

    if (!questions.length) {
      return NextResponse.json(
        { error: "No questions were generated from this transcript." },
        { status: 502 }
      );
    }

    return NextResponse.json({ questions });
  } catch (err) {
    console.error("Quiz generation error:", err);

    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to generate the quiz.",
      },
      { status: 500 }
    );
  }
}
