import { Hono } from "hono";
import { buildSessionConfig, isSttModel } from "../src/stt.ts";

interface Env {
  OPENAI_API_KEY?: string;
}

const TOKEN_TTL_SECONDS = 60;

const app = new Hono<{ Bindings: Env }>();

// Issues a short-lived token that lets the browser open one transcription
// session with OpenAI. The API key itself never leaves the Worker.
app.post("/api/copilot/stt-token", async (c) => {
  const apiKey = c.env.OPENAI_API_KEY;
  if (!apiKey) return c.json({ error: "OPENAI_API_KEY が設定されていません" }, 500);

  const body: unknown = await c.req.json().catch(() => null);
  const model = typeof body === "object" && body !== null && "model" in body ? body.model : null;
  if (!isSttModel(model)) return c.json({ error: "model が不正です" }, 400);

  const response = await fetch("https://api.openai.com/v1/realtime/client_secrets", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      expires_after: { anchor: "created_at", seconds: TOKEN_TTL_SECONDS },
      session: buildSessionConfig(model),
    }),
  });
  if (!response.ok) {
    return c.json({ error: `OpenAI がトークンの発行を拒否しました: ${await response.text()}` }, 502);
  }

  const secret: unknown = await response.json();
  if (typeof secret !== "object" || secret === null || !("value" in secret)) {
    return c.json({ error: "OpenAI の応答にトークンがありません" }, 502);
  }
  c.header("Cache-Control", "no-store");
  return c.json({ token: secret.value });
});

export default app;
