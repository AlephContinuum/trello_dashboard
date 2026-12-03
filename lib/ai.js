// One call to Groq's free, OpenAI-compatible API. Runs only on the server, so the key never reaches the browser.
const MODEL = process.env.GROQ_MODEL || "openai/gpt-oss-120b";

export async function summarize(boardText, boardTitle) {
  if (!process.env.GROQ_API_KEY) throw new Error("AI summary is not set up (GROQ_API_KEY is missing)");

  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.GROQ_API_KEY}` },
    signal: AbortSignal.timeout(30_000),
    body: JSON.stringify({
      model: MODEL,
      // 1024 leaves room for reasoning models, which think before answering
      max_tokens: 1024,
      temperature: 0.3,
      ...(MODEL.startsWith("openai/gpt-oss") ? { reasoning_effort: "low" } : {}),
      messages: [
        {
          role: "system",
          content:
            "You summarize project boards for a team lead. Reply in plain text, no markdown symbols. " +
            "Give: one sentence on overall progress (mention counts), then short lines starting with " +
            "'Done:', 'In progress:', 'Risks:' (OVERDUE first, then DUE SOON, URGENT, BEHIND PLAN and blocked items, " +
            "with their dates; or 'none') and 'Next:' (most urgent first). " +
            "Copy each card's tags exactly as given (HIGH is not URGENT). " +
            "Use only facts from the board. Under 140 words.",
        },
        { role: "user", content: `Board "${boardTitle}":\n\n${boardText}` },
      ],
    }),
  });

  if (!res.ok) {
    if (res.status === 429) throw new Error("The free AI quota is used up for now, please try again in a minute");
    if (res.status === 413) throw new Error("This board is too big for the free AI tier to summarize");
    throw new Error(`AI service error (${res.status})`);
  }
  const data = await res.json();
  // Some open models put their reasoning inline as <think>...</think>; keep only the answer
  const text = (data.choices?.[0]?.message?.content ?? "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
  if (!text) throw new Error("The AI returned an empty summary, please try again");
  return text;
}
