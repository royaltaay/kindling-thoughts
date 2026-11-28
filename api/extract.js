// Turns a brain dump into the handful of ideas worth writing about.
// Each idea has a label to put on the page and cues that tell the app when your draft has covered it.
// Labels may name an idea in better words than were said ("the economics" for a ramble about pay);
// the prose stays yours, because nothing here ever writes sentences.
import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';

const MAX_CHARS = 12000;          // about 2,000 spoken words: one long dump
const MAX_HAVE = 40;
const Out = z.object({
  ideas: z.array(z.object({
    label: z.string(),
    cues: z.array(z.string()),
  })),
});

const SYSTEM = `You help someone turn a spoken brain dump into notes they will write from. The transcript is raw speech-to-text: rambling, repetitive, circling back, lightly punctuated.

Find the ideas: the few distinct points, claims or concerns the speaker keeps returning to. Several sentences about one thing are one idea. A passing aside is not an idea.

For each idea, write a label of one to five words that names it, in the way a person jots a heading on a notepad.
- If the speaker already put the idea in a vivid or characteristic phrase, use their exact words. Their own phrasing is worth keeping.
- If the idea is spread across a ramble, or their words are vague, name the idea one level up. Talk about pay, salaries and what things cost becomes "the economics". Talk about people quitting after the first week becomes "early drop-off".
- Labels are plain noun phrases or short claims. No full sentences, no trailing punctuation, no jargon the speaker would not use.

For each idea, also give two to six cues: words or short phrases that would show up in the speaker's own writing if they covered this idea. Draw them from the transcript and add the closest everyday synonyms. Make cues specific to this idea. Never use words that would appear in almost any writing (people, thing, really, good, make).

Cover the whole transcript, from the first sentence to the last: every distinct point gets an idea, including weighing-up and trade-offs (costs against gains is an idea). Return the ideas in the order the speaker first raised them, usually three to eight for a few minutes of talk.

You may be given ideas that are already on the page. Return only ideas that are genuinely new. Do not restate, rename or split an existing one. If nothing new is worth adding, return an empty list.`;

const words = (s) => (s.toLowerCase().replace(/’/g, "'").match(/[\p{L}\p{N}]+(?:'[\p{L}]+)*/gu) || []);
const clean = (s) => s.trim().replace(/^[\s"'“”.,;:!?-]+|[\s"'“”.,;:!?-]+$/g, '').replace(/\s+/g, ' ');

// Only pages served by this deployment (or a local dev server) may spend the key.
function allowed(req) {
  const origin = req.headers.origin;
  if (!origin) return req.headers['sec-fetch-site'] === 'same-origin';
  try {
    const o = new URL(origin), host = req.headers['x-forwarded-host'] || req.headers.host;
    return o.host === host || o.hostname === 'localhost' || o.hostname === '127.0.0.1';
  } catch { return false; }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!allowed(req)) return res.status(403).json({ error: 'forbidden' });
  if (!String(req.headers['content-type'] || '').includes('application/json')) return res.status(415).json({ error: 'json only' });

  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  const have = Array.isArray(req.body?.have)
    ? req.body.have.filter((p) => typeof p === 'string' && p.length <= 80).slice(0, MAX_HAVE) : [];
  if (!text) return res.status(200).json({ ideas: [] });
  if (text.length > MAX_CHARS) return res.status(413).json({ error: 'too_long' });

  try {
    const client = new Anthropic({ maxRetries: 1, timeout: 25_000 });
    const response = await client.beta.messages.parse({
      model: 'claude-opus-5-5',
      max_tokens: 2000,
      output_config: { effort: 'medium', format: betaZodOutputFormat(Out) },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: SYSTEM,
      messages: [{
        role: 'user',
        content: `<transcript>\n${text}\n</transcript>\n\n<already_on_the_page>\n${have.join('\n') || '(none)'}\n</already_on_the_page>`,
      }],
    });
    if (response.stop_reason === 'refusal' || !response.parsed_output) return res.status(502).json({ error: 'no_result' });

    // Hold the model to the shape the page needs.
    const seen = new Set(have.map((p) => words(p).join(' ')));
    const ideas = [];
    for (const idea of response.parsed_output.ideas.slice(0, 12)) {
      const label = clean(idea.label), key = words(label).join(' ');
      const n = words(label).length;
      if (!n || n > 5 || label.length > 60 || seen.has(key)) continue;
      seen.add(key);
      const cues = [...new Set(idea.cues.map(clean).filter((c) => { const w = words(c).length; return w >= 1 && w <= 4 && c.length <= 40; }))].slice(0, 6);
      ideas.push({ label, cues });
    }
    return res.status(200).json({ ideas });
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) return res.status(429).json({ error: 'busy' });
    if (err instanceof Anthropic.AuthenticationError) return res.status(503).json({ error: 'no_model' });
    // No credentials at all (no key, no signed-in profile): the client throws before any request.
    if (!(err instanceof Anthropic.APIError) && /api.?key|auth|credential/i.test(String(err?.message))) return res.status(503).json({ error: 'no_model' });
    console.error('extract failed', err?.status, err?.error?.error?.type || err?.message);
    return res.status(502).json({ error: 'failed' });
  }
}
