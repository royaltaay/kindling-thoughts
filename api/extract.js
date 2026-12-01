// Turns a brain dump into two layers of notes, themes and ideas, with the hosted model. The prompt, the
// limits and the clean-up live in ../notes.js, which the page also uses when you bring your own key.
// Which model answers is set by environment variables; see lib/model.js and .env.example.
import { z } from 'zod';
import { ask, ModelError } from '../lib/model.js';
import { allowed, unlocked } from '../lib/guard.js';
import { SYSTEM, MAX_CHARS, tidyPage, userMessage, shape } from '../notes.js';

const Out = z.object({
  themes: z.array(z.object({
    name: z.string(),
    ideas: z.array(z.object({
      label: z.string(),
      cues: z.array(z.string()),
    })),
  })),
});

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!allowed(req)) return res.status(403).json({ error: 'forbidden' });
  if (!unlocked(req)) return res.status(401).json({ error: 'locked' });
  if (!String(req.headers['content-type'] || '').includes('application/json')) return res.status(415).json({ error: 'json only' });

  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  const page = tidyPage(req.body?.page);
  if (!text) return res.status(200).json({ themes: [] });
  if (text.length > MAX_CHARS) return res.status(413).json({ error: 'too_long' });

  try {
    const out = await ask({ system: SYSTEM, schema: Out, name: 'notes', maxTokens: 2000, effort: 'medium', user: userMessage(text, page) });
    return res.status(200).json({ themes: shape(out, page) });
  } catch (err) { return fail(res, err, 'extract'); }
}

// busy → the page waits and retries; no_model → it quietly uses its built-in picker; failed → it says so.
function fail(res, err, what) {
  const kind = err instanceof ModelError ? err.kind : 'failed';
  if (kind !== 'busy' && err?.message !== 'KINDLING_PROVIDER=none') console.error(`${what}: ${kind}${err?.message && err.message !== kind ? ` (${err.message})` : ''}`);
  return res.status(kind === 'busy' ? 429 : kind === 'no_model' ? 503 : 502).json({ error: kind });
}
