// Turns a brain dump into two layers of notes.
// Themes: the big subjects, named one level up from what was said ("the economics" for a ramble
// about pay, revenue and rent). Ideas: the bite-sized points under each theme, in your words where
// you said it well. Each idea carries cues that tell the app when your draft has covered it.
// The prose stays yours: nothing here ever writes sentences.
// Which model answers is set by environment variables; see lib/model.js and .env.example.
import { z } from 'zod';
import { ask, ModelError } from '../lib/model.js';
import { allowed, unlocked } from '../lib/guard.js';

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

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!allowed(req)) return res.status(403).json({ error: 'forbidden' });
  if (!unlocked(req)) return res.status(401).json({ error: 'locked' });
  if (!String(req.headers['content-type'] || '').includes('application/json')) return res.status(415).json({ error: 'json only' });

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
    const out = await ask({
      system: SYSTEM, schema: Out, name: 'notes', maxTokens: 2000, effort: 'medium',
      user: `<transcript>\n${text}\n</transcript>\n\n<already_on_the_page>\n${pageText}\n</already_on_the_page>`,
    });

    // Hold the model to the shape the page needs.
    const seen = new Set(have.map((p) => words(p).join(' ')));
    const themes = [];
    for (const t of out.themes.slice(0, MAX_THEMES)) {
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
  } catch (err) { return fail(res, err, 'extract'); }
}

// busy → the page waits and retries; no_model → it quietly uses its built-in picker; failed → it says so.
function fail(res, err, what) {
  const kind = err instanceof ModelError ? err.kind : 'failed';
  if (kind !== 'busy') console.error(`${what}: ${kind}${err?.message && err.message !== kind ? ` (${err.message})` : ''}`);
  return res.status(kind === 'busy' ? 429 : kind === 'no_model' ? 503 : 502).json({ error: kind });
}
