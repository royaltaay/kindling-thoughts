// What Kindling asks a model for, shared by the server route (api/extract.js) and the browser, which asks
// the model itself when you've added your own key (byok.js). One prompt, one set of limits, one clean-up,
// so the two paths can't drift apart. No dependencies: this file runs in both places.
//
// Two layers of notes. Themes: the big subjects, named one level up from what was said ("the economics"
// for a ramble about pay, revenue and rent). Ideas: the bite-sized points under each theme, in your words
// where you said it well. Each idea carries cues that tell the app when your draft has covered it.
// The prose stays yours: nothing here ever writes sentences.

export const MAX_CHARS = 12000;          // about 2,000 spoken words: one long dump
export const MAX_HAVE = 40;              // ideas already on the page
export const MAX_THEMES = 8;

export const SYSTEM = `You help someone turn a spoken brain dump into notes they will write from. The transcript is raw speech-to-text: rambling, repetitive, circling back, lightly punctuated.

Work in two layers.

Themes are the big subjects the speaker is really talking about. Name each one level up from their words, the way a sharp editor would title a section: one to three words, plain and precise. Talk of salary, rent, revenue and what things cost is "the economics". Talk of a manager who asks what you want to learn is "room to grow". Talk of being tired and needing a break is "energy". A theme names the subject, not a conclusion about it, and never the speaker's tone or manner ("candor", "reassurance", "frustration" describe how something was said, not what it is about). Name what they are getting at: the situation, the problem, the decision, the relationship. If a theme gathers more than five or six ideas, it is probably two subjects: split it. Usually two to five themes; a short dump may have one.

Ideas are the specific points under a theme: the claims, concerns and turns of phrase the speaker would be upset to lose. Each idea gets a label of one to five words.
- Every label must make sense on its own, read later without the transcript. Filler and fragments ("I can see", "it might be intense", "not the cleanest thing") are never labels.
- If the speaker put a point in a vivid or characteristic phrase that carries the point by itself, use their exact words.
- Otherwise, or if the point is spread across a ramble, name it plainly in a few words.
- No full sentences, no trailing punctuation, no jargon the speaker would not use.
- An idea's label must say something its theme's name does not.

For each idea, also give two to six cues: words or short phrases that would show up in the speaker's own writing if they covered this point. Draw them from the transcript and add the closest everyday synonyms. Make cues specific to this point. Never use words that would appear in almost any writing (people, thing, really, good, make).

Cover the whole transcript, from the first sentence to the last: every distinct point belongs to an idea, including weighing-up and trade-offs. Order themes by when the speaker first raised them, and ideas within a theme the same way.

You may be given themes and ideas already on the page. Do not repeat or rename them. When a new idea fits an existing theme, return that theme with exactly the same name and only the new ideas. Create a new theme only for a genuinely new subject. Return only what is new; if nothing is, return an empty list.`;

// The reply's shape, as JSON Schema, for models asked in plain JSON rather than through a schema tool.
export const NOTES_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['themes'],
  properties: { themes: { type: 'array', items: {
    type: 'object', additionalProperties: false, required: ['name', 'ideas'],
    properties: { name: { type: 'string' }, ideas: { type: 'array', items: {
      type: 'object', additionalProperties: false, required: ['label', 'cues'],
      properties: { label: { type: 'string' }, cues: { type: 'array', items: { type: 'string' } } },
    } } },
  } } },
};
export const JSON_ONLY = `\n\nReply with only a JSON object matching this schema, no other text:\n${JSON.stringify(NOTES_SCHEMA)}`;

const words = (s) => (String(s).toLowerCase().replace(/’/g, "'").match(/[\p{L}\p{N}]+(?:'[\p{L}]+)*/gu) || []);
const clean = (s) => String(s).trim().replace(/^[\s"'“”.,;:!?-]+|[\s"'“”.,;:!?-]+$/g, '').replace(/\s+/g, ' ');

// What's already on the page: [{ name, ideas: [label] }], with name '' for ideas outside any theme.
export function tidyPage(page) {
  return (Array.isArray(page) ? page : []).slice(0, MAX_THEMES + 1)
    .filter((t) => t && typeof t.name === 'string' && t.name.length <= 40 && Array.isArray(t.ideas))
    .map((t) => ({ name: t.name, ideas: t.ideas.filter((i) => typeof i === 'string' && i.length <= 80).slice(0, MAX_HAVE) }));
}

export function userMessage(text, page) {
  const pageText = page.length
    ? page.map((t) => `${t.name ? `Theme: ${t.name}` : 'No theme'}\n${t.ideas.map((i) => `- ${i}`).join('\n')}`).join('\n\n')
    : '(none)';
  return `<transcript>\n${text}\n</transcript>\n\n<already_on_the_page>\n${pageText}\n</already_on_the_page>`;
}

// Hold the model to the shape the page needs, whatever it sent back.
export function shape(out, page) {
  const have = page.flatMap((t) => t.ideas).slice(0, MAX_HAVE);
  const seen = new Set(have.map((p) => words(p).join(' ')));
  const themes = [];
  for (const t of (Array.isArray(out?.themes) ? out.themes : []).slice(0, MAX_THEMES)) {
    if (!t || typeof t.name !== 'string' || !Array.isArray(t.ideas)) continue;
    const name = clean(t.name), n = words(name).length;
    if (!n || n > 4 || name.length > 40) continue;
    const ideas = [];
    for (const idea of t.ideas.slice(0, 10)) {
      if (!idea || typeof idea.label !== 'string') continue;
      const label = clean(idea.label), key = words(label).join(' '), m = words(label).length;
      if (!m || m > 5 || label.length > 60 || seen.has(key)) continue;
      seen.add(key);
      const cues = [...new Set((Array.isArray(idea.cues) ? idea.cues : []).filter((c) => typeof c === 'string').map(clean)
        .filter((c) => { const w = words(c).length; return w >= 1 && w <= 4 && c.length <= 40; }))].slice(0, 6);
      ideas.push({ label, cues });
    }
    if (ideas.length) themes.push({ name, ideas });
  }
  return themes;
}

// The first JSON object in a reply, tolerating a code fence or a sentence around it.
export function firstJSON(text) {
  const s = String(text).replace(/^```(?:json)?\s*|\s*```$/g, '').trim();
  try { return JSON.parse(s); } catch {}
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a >= 0 && b > a) { try { return JSON.parse(s.slice(a, b + 1)); } catch {} }
  return null;
}
