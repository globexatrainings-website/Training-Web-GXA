import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI, Type } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get("video") as File | null;
    const title = (formData.get("title") as string) || "Training Video";
    const questionCount = Number(formData.get("count") || 5);

    if (!file) {
      return NextResponse.json({ error: "No video file provided" }, { status: 400 });
    }

    // Upload the video to Gemini Files API so the model can inspect it
    const uploaded = await ai.files.upload({
      file,
      config: { mimeType: file.type || "video/mp4" },
    });

    if (!uploaded.name) {
      return NextResponse.json(
        { error: "Uploaded file missing resource name" },
        { status: 500 }
      );
    }

    const fileName = uploaded.name;

    // Wait until Gemini finishes processing the video
    let fileState = await ai.files.get({ name: fileName });
    while (fileState.state === "PROCESSING") {
      await new Promise((resolve) => setTimeout(resolve, 2000));
      fileState = await ai.files.get({ name: fileName });
    }

    if (fileState.state === "FAILED") {
      await ai.files.delete({ name: fileName }).catch(() => {});
      return NextResponse.json({ error: "Video processing failed" }, { status: 500 });
    }

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: [
        uploaded,
        `Create ${questionCount} multiple-choice quiz questions based on the training video "${title}". Each question must have 4 options, the index (0-3) of the correct option, a short explanation, and an approximate timestamp in seconds where the answer is discussed.`,
      ],
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              id: { type: Type.STRING },
              question: { type: Type.STRING },
              options: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              correctIndex: { type: Type.INTEGER },
              explanation: { type: Type.STRING },
              timestampSec: { type: Type.INTEGER },
            },
            required: ["id", "question", "options", "correctIndex"],
          },
        },
      },
    });

    // Clean up temporary file after generating questions
    await ai.files.delete({ name: fileName }).catch(() => {});

    const questions = JSON.parse(response.text || "[]");
    return NextResponse.json({ questions });
  } catch (err) {
    console.error("Quiz generation error:", err);
    return NextResponse.json({ error: "Failed to generate quiz" }, { status: 500 });
  }
}
