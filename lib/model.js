// One door to whichever model you run. Kindling only ever asks a model for structured notes (themes,
// ideas, cues) or short rewrites; it never asks it to write your prose. So any model that can return
// JSON will do: Claude, or anything that speaks the OpenAI chat API (Ollama, LM Studio, llama.cpp,
// OpenRouter, OpenAI itself).
//
// Configure with environment variables (see .env.example):
//   KINDLING_PROVIDER  anthropic (default) | openai | none (no model: the page uses its built-in picker)
//   KINDLING_MODEL     the model name, e.g. claude-opus-5-5, llama3.1:8b, qwen2.5:14b
//   KINDLING_BASE_URL  for openai-compatible servers, e.g. http://localhost:11434/v1 (Ollama)
//   KINDLING_API_KEY   for providers that need one (Anthropic also reads ANTHROPIC_API_KEY)
import { z } from 'zod';

export const provider = () => (process.env.KINDLING_PROVIDER || 'anthropic').toLowerCase();

// The three things that can go wrong, in terms the page understands.
export class ModelError extends Error {
  constructor(kind, message) { super(message || kind); this.kind = kind; }   // 'busy' | 'no_model' | 'failed'
}

/**
 * Ask the model for one JSON object matching `schema` (a zod schema).
 * effort: 'low' | 'medium' — a hint for models that take one; others ignore it.
 */
export async function ask({ system, user, schema, name = 'result', maxTokens = 2000, effort = 'medium' }) {
  if (provider() === 'none') throw new ModelError('no_model', 'KINDLING_PROVIDER=none');
  return provider() === 'openai' ? askOpenAI({ system, user, schema, name, maxTokens })
    : askAnthropic({ system, user, schema, maxTokens, effort });
}

/* ---------- Claude ---------- */
async function askAnthropic({ system, user, schema, maxTokens, effort }) {
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  const { betaZodOutputFormat } = await import('@anthropic-ai/sdk/helpers/beta/zod');
  const apiKey = process.env.KINDLING_API_KEY || process.env.ANTHROPIC_API_KEY;   // or an `ant auth login` sign-in
  try {
    const client = new Anthropic({ ...(apiKey ? { apiKey } : {}), maxRetries: 1, timeout: 25_000 });
    const response = await client.beta.messages.parse({
      model: process.env.KINDLING_MODEL || 'claude-opus-5-5',
      max_tokens: maxTokens,
      output_config: { effort, format: betaZodOutputFormat(schema) },
      betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
      system,
      messages: [{ role: 'user', content: user }],
    });
    if (response.stop_reason === 'refusal' || !response.parsed_output) throw new ModelError('failed', 'no result');
    return response.parsed_output;
  } catch (err) {
    if (err instanceof ModelError) throw err;
    if (err instanceof Anthropic.RateLimitError) throw new ModelError('busy');
    if (err instanceof Anthropic.AuthenticationError) throw new ModelError('no_model', 'not signed in');
    // No credentials at all (no key, no signed-in profile): the client throws before any request.
    if (!(err instanceof Anthropic.APIError) && /api.?key|auth|credential/i.test(String(err?.message))) throw new ModelError('no_model', 'no key');
    throw new ModelError('failed', `${err?.status || ''} ${err?.error?.error?.type || err?.message}`.trim());
  }
}

/* ---------- anything that speaks the OpenAI chat API ---------- */
// Small local models wander off-format, so the reply is pinned to the schema where the server allows
// it (json_schema), falls back to plain JSON mode where it doesn't, and is always checked here.
async function askOpenAI({ system, user, schema, name, maxTokens }) {
  const base = (process.env.KINDLING_BASE_URL || 'http://localhost:11434/v1').replace(/\/+$/, '');
  const model = process.env.KINDLING_MODEL;
  if (!model) throw new ModelError('no_model', 'set KINDLING_MODEL');
  const key = process.env.KINDLING_API_KEY;
  const jsonSchema = z.toJSONSchema(schema);
  const body = (format) => JSON.stringify({
    model, max_tokens: maxTokens, temperature: 0.2,
    messages: [
      { role: 'system', content: `${system}\n\nReply with only a JSON object matching this schema, no other text:\n${JSON.stringify(jsonSchema)}` },
      { role: 'user', content: user },
    ],
    response_format: format,
  });
  const call = async (format) => {
    let r;
    try {
      r = await fetch(`${base}/chat/completions`, {
        method: 'POST', signal: AbortSignal.timeout(90_000),   // local models on a laptop can be slow
        headers: { 'content-type': 'application/json', ...(key ? { authorization: `Bearer ${key}` } : {}) },
        body: body(format),
      });
    } catch (err) {
      if (err?.name === 'TimeoutError') throw new ModelError('failed', 'timed out');   // slow, not missing: don't switch the model off
      // Nothing listening (Ollama not started) reads as "no model", so the page uses its basic picker.
      throw new ModelError('no_model', `can't reach ${base}: ${err?.cause?.code || err?.message}`);
    }
    return r;
  };
  let r = await call({ type: 'json_schema', json_schema: { name, schema: jsonSchema, strict: true } });
  if (r.status === 400 || r.status === 422) r = await call({ type: 'json_object' });   // server without schema support
  if (r.status === 429) throw new ModelError('busy');
  if (r.status === 401 || r.status === 403) throw new ModelError('no_model', 'the model server refused the key');
  if (r.status === 404) throw new ModelError('no_model', `no model "${model}" at ${base}`);
  if (!r.ok) throw new ModelError('failed', `${r.status} ${(await r.text()).slice(0, 200)}`);
  const data = await r.json();
  const text = data?.choices?.[0]?.message?.content ?? '';
  const parsed = schema.safeParse(firstJSON(text));
  if (!parsed.success) throw new ModelError('failed', 'the model replied in the wrong shape');
  return parsed.data;
}

// The first JSON object in a reply, tolerating a code fence or a sentence around it.
function firstJSON(text) {
  const s = String(text).replace(/^```(?:json)?\s*|\s*```$/g, '').trim();
  try { return JSON.parse(s); } catch {}
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a >= 0 && b > a) { try { return JSON.parse(s.slice(a, b + 1)); } catch {} }
  return null;
}
