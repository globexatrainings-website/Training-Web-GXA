async function handleSubmit(e: React.FormEvent) {
  e.preventDefault();
  if (!traineeName.trim()) {
    setStatusMessage("Please enter your name before submitting.");
    return;
  }

  if (!supabase) {
    setSaving(false);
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
