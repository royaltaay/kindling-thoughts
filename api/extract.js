// Turns a brain dump into two layers of notes.
// Themes: the big subjects, named one level up from what was said ("the economics" for a ramble
// about pay, revenue and rent). Ideas: the bite-sized points under each theme, in your words where
// you said it well. Each idea carries cues that tell the app when your draft has covered it.
// The prose stays yours: nothing here ever writes sentences.
import Anthropic from '@anthropic-ai/sdk';
import { createHash, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';

const MAX_CHARS = 12000;          // about 2,000 spoken words: one long dump
const MAX_HAVE = 40;              // ideas already on the page
const MAX_THEMES = 8;
const Out = z.object({
  themes: z.array(z.object({
    name: z.string(),
    ideas: z.array(z.object({
      label: z.string(),
      cues: z.array(z.string()),
    })),
  })),
});

const SYSTEM = `You help someone turn a spoken brain dump into notes they will write from. The transcript is raw speech-to-text: rambling, repetitive, circling back, lightly punctuated.

Work in two layers.

Themes are the big subjects the speaker is really talking about. Name each one level up from their words, the way a sharp editor would title a section: one to three words, plain and precise. Talk of salary, rent, revenue and what things cost is "the economics". Talk of a manager who asks what you want to learn is "room to grow". Talk of being tired and needing a break is "energy". A theme names the subject, not a conclusion about it. Usually two to five themes; a short dump may have one.

Ideas are the specific points under a theme: the claims, concerns and turns of phrase the speaker would be upset to lose. Each idea gets a label of one to five words.
- If the speaker put the point in a vivid or characteristic phrase, use their exact words.
- If the point is spread across a ramble, name it plainly in a few words.
- No full sentences, no trailing punctuation, no jargon the speaker would not use.
- An idea's label must say something its theme's name does not.

For each idea, also give two to six cues: words or short phrases that would show up in the speaker's own writing if they covered this point. Draw them from the transcript and add the closest everyday synonyms. Make cues specific to this point. Never use words that would appear in almost any writing (people, thing, really, good, make).

Cover the whole transcript, from the first sentence to the last: every distinct point belongs to an idea, including weighing-up and trade-offs. Order themes by when the speaker first raised them, and ideas within a theme the same way.

You may be given themes and ideas already on the page. Do not repeat or rename them. When a new idea fits an existing theme, return that theme with exactly the same name and only the new ideas. Create a new theme only for a genuinely new subject. Return only what is new; if nothing is, return an empty list.`;

const words = (s) => (s.toLowerCase().replace(/’/g, "'").match(/[\p{L}\p{N}]+(?:'[\p{L}]+)*/gu) || []);
const clean = (s) => s.trim().replace(/^[\s"'“”.,;:!?-]+|[\s"'“”.,;:!?-]+$/g, '').replace(/\s+/g, ' ');

// While Kindling is private, the model only answers to someone holding the access code (ACCESS_CODE).
// With no code configured (local development) the check is skipped.
const digest = (v) => createHash('sha256').update(String(v)).digest();
function unlocked(req) {
  const need = process.env.ACCESS_CODE;
  if (!need) return true;
  return timingSafeEqual(digest(req.headers['x-access-code'] || ''), digest(need));
}

// Only pages served by this deployment (or a local dev server) may spend the key.
function allowed(req) {
  const origin = req.headers.origin;
  if (!origin) return req.headers['sec-fetch-site'] === 'same-origin';
  try {
    const o = new URL(origin), host = req.headers['x-forwarded-host'] || req.headers.host;
    return o.host === host || o.hostname === 'localhost' || o.hostname === '127.0.0.1';
  } catch { return false; }
}

// ---------- iterate on a selection, without leaving the writer's voice ----------
// tighten: delete words only. Every option must be the selection with words removed, in order.
// yours:   rephrase using the writer's own words from what they said. Options that lean on
//          vocabulary they never used are dropped.
const Alts = z.object({ options: z.array(z.string()) });
const ITERATE = {
  tighten: `You tighten a passage someone wrote. You may only delete words. Never add, replace, reorder or respell a word; keep their punctuation where possible (you may drop a comma or capitalise a new first word). Give three versions, from lightly to strongly tightened. Each must still read as a correct sentence and keep its meaning.`,
  yours: `You help someone say a passage better in their own voice. You are given what they said out loud (the transcript) and the passage they wrote. Rewrite only the passage, three different ways, using their own words and turns of phrase from the transcript and the passage wherever you can. Do not add ideas, facts or opinions they didn't express. Do not use words they wouldn't use. Keep each option about the same length or shorter. Never introduce names, pronouns or genders for people that the writer didn't use.`,
};
const SMALL_WORDS = new Set('a an the of to and or but for in on at with by is are was were be been it its this that these those i me my we our you your they them their he she his her as from into so if then than not no do does did have has had will would can could should just very really'.split(' '));
const isSubsequence = (want, have) => { let i = 0; for (const w of have) if (w === want[i]) i++; return i === want.length; };
async function iterate(req, res) {
  const mode = req.body?.mode === 'yours' ? 'yours' : 'tighten';
  const sel = typeof req.body?.selection === 'string' ? req.body.selection.trim() : '';
  const before = typeof req.body?.before === 'string' ? req.body.before.slice(-600) : '';
  const after = typeof req.body?.after === 'string' ? req.body.after.slice(0, 600) : '';
  const said = typeof req.body?.transcript === 'string' ? req.body.transcript.slice(-MAX_CHARS) : '';
  if (!sel || sel.length > 1200) return res.status(400).json({ error: 'selection' });
  const client = new Anthropic({ maxRetries: 1, timeout: 25_000 });
  const response = await client.beta.messages.parse({
    model: 'claude-opus-5-5', max_tokens: 1500,
    output_config: { effort: 'low', format: betaZodOutputFormat(Alts) },
    betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
    system: ITERATE[mode],
    messages: [{ role: 'user', content: `${mode === 'yours' ? `<what_they_said>\n${said || '(nothing)'}\n</what_they_said>\n\n` : ''}<before>${before}</before>\n<passage>${sel}</passage>\n<after>${after}</after>` }],
  });
  if (response.stop_reason === 'refusal' || !response.parsed_output) return res.status(502).json({ error: 'no_result' });
  const selWords = words(sel), own = new Set([...words(said), ...selWords]);
  const options = [];
  for (const raw of response.parsed_output.options.slice(0, 5)) {
    const o = raw.trim().replace(/^["“]|["”]$/g, '');
    const w = words(o);
    if (!o || o === sel || options.includes(o) || o.length > sel.length * 1.4 + 20) continue;
    if (mode === 'tighten' && !(w.length < selWords.length && isSubsequence(w, selWords))) continue;
    if (mode === 'yours') {
      const content = w.filter((x) => !SMALL_WORDS.has(x));
      const mine = content.filter((x) => own.has(x)).length;
      if (content.length && mine / content.length < 0.75) continue;
    }
    options.push(o);
    if (options.length === 3) break;
  }
  return res.status(200).json({ options });
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!allowed(req)) return res.status(403).json({ error: 'forbidden' });
  if (!unlocked(req)) return res.status(401).json({ error: 'locked' });
  if (!String(req.headers['content-type'] || '').includes('application/json')) return res.status(415).json({ error: 'json only' });

  if (req.body?.action === 'iterate') {
    try { return await iterate(req, res); }
    catch (err) {
      if (err instanceof Anthropic.RateLimitError) return res.status(429).json({ error: 'busy' });
      if (err instanceof Anthropic.AuthenticationError) return res.status(503).json({ error: 'no_model' });
      if (!(err instanceof Anthropic.APIError) && /api.?key|auth|credential/i.test(String(err?.message))) return res.status(503).json({ error: 'no_model' });
      console.error('iterate failed', err?.status, err?.message);
      return res.status(502).json({ error: 'failed' });
    }
  }
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  // What's already on the page: [{ name, ideas: [label] }], with name '' for ideas outside any theme.
  const page = (Array.isArray(req.body?.page) ? req.body.page : []).slice(0, MAX_THEMES + 1)
    .filter((t) => t && typeof t.name === 'string' && t.name.length <= 40 && Array.isArray(t.ideas))
    .map((t) => ({ name: t.name, ideas: t.ideas.filter((i) => typeof i === 'string' && i.length <= 80).slice(0, MAX_HAVE) }));
  const have = page.flatMap((t) => t.ideas).slice(0, MAX_HAVE);
  const pageText = page.length
    ? page.map((t) => `${t.name ? `Theme: ${t.name}` : 'No theme'}\n${t.ideas.map((i) => `- ${i}`).join('\n')}`).join('\n\n')
    : '(none)';
  if (!text) return res.status(200).json({ themes: [] });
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
        content: `<transcript>\n${text}\n</transcript>\n\n<already_on_the_page>\n${pageText}\n</already_on_the_page>`,
      }],
    });
    if (response.stop_reason === 'refusal' || !response.parsed_output) return res.status(502).json({ error: 'no_result' });

    // Hold the model to the shape the page needs.
    const seen = new Set(have.map((p) => words(p).join(' ')));
    const themes = [];
    for (const t of response.parsed_output.themes.slice(0, MAX_THEMES)) {
      const name = clean(t.name), n = words(name).length;
      if (!n || n > 4 || name.length > 40) continue;
      const ideas = [];
      for (const idea of t.ideas.slice(0, 10)) {
        const label = clean(idea.label), key = words(label).join(' '), m = words(label).length;
        if (!m || m > 5 || label.length > 60 || seen.has(key)) continue;
        seen.add(key);
        const cues = [...new Set(idea.cues.map(clean).filter((c) => { const w = words(c).length; return w >= 1 && w <= 4 && c.length <= 40; }))].slice(0, 6);
        ideas.push({ label, cues });
      }
      if (ideas.length) themes.push({ name, ideas });
    }
    return res.status(200).json({ themes });
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) return res.status(429).json({ error: 'busy' });
    if (err instanceof Anthropic.AuthenticationError) return res.status(503).json({ error: 'no_model' });
    // No credentials at all (no key, no signed-in profile): the client throws before any request.
    if (!(err instanceof Anthropic.APIError) && /api.?key|auth|credential/i.test(String(err?.message))) return res.status(503).json({ error: 'no_model' });
    console.error('extract failed', err?.status, err?.error?.error?.type || err?.message);
    return res.status(502).json({ error: 'failed' });
  }
}
