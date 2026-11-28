// Pulls short key phrases out of a brain dump.
// Rule that matters: every phrase is a verbatim span of what was said. Nothing is reworded.

const STOP = new Set(`a an the and or but so because if then than that this these those there here it its it's
i i'm i've i'd i'll me my mine myself we we're we've our us you you're your they they're them their he she his her
is am are was were be been being do does did doing done have has had having will would can could should shall may might must
to of in on at by for with without from into onto about as over under between through up down out off around before after
not no yes also very too more most much many some any each every all both either neither own same such only other another
what which who whom whose when where why how again once ever never always often sometimes one two
get gets got getting go goes going went make makes made making want wants wanted think thinking thought know knows knew
say says said see feel feels felt need needs use uses using used lot lots bit way ways able let lets let's
don't doesn't didn't can't won't isn't aren't wasn't that's there's what's i'd it'll back come comes came take takes
put keep keeps try trying tried love loved good great`.split(/\s+/));

const FILLER = new Set(`like just really kind sort maybe actually basically literally stuff thing things something
anything everything someone somehow okay ok um uh yeah well right mean guess probably pretty quite totally definitely
honestly gonna wanna kinda sorta almost even still anyway`.split(/\s+/));

const WORD = /[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu;
const norm = (w) => w.toLowerCase().replace(/’/g, "'");

export function keyOf(text) {
  return (text.match(WORD) || []).map(norm).join(' ');
}

const isContent = (w) => !STOP.has(w) && !FILLER.has(w) && w.length > 2;

export function extract(text, { includeTail = true, maxWords = 5 } = {}) {
  // Sentence-ish chunks. Speech arrives one utterance per line, so newlines count.
  const chunks = [];
  const re = /[^.!?\n;:]+/g;
  let m;
  while ((m = re.exec(text))) chunks.push({ start: m.index, body: m[0] });
  if (!includeTail && chunks.length && !/[.!?\n;:]\s*$/.test(text)) chunks.pop();

  // How often each content word shows up across the whole dump: repeated words are themes.
  const tf = new Map();
  for (const w of text.match(WORD) || []) {
    const n = norm(w);
    if (isContent(n)) tf.set(n, (tf.get(n) || 0) + 1);
  }

  const picked = [];
  const overlaps = (set) =>
    picked.some((p) => {
      let shared = 0;
      for (const w of set) if (p.set.has(w)) shared++;
      return shared / Math.min(set.size, p.set.size) >= 0.6;
    });

  for (const chunk of chunks) {
    const toks = [];
    WORD.lastIndex = 0;
    let t;
    while ((t = WORD.exec(chunk.body))) {
      toks.push({ w: norm(t[0]), s: t.index, e: t.index + t[0].length });
    }
    if (toks.length < 4) continue;

    const cands = [];
    for (let i = 0; i < toks.length; i++) {
      if (!isContent(toks[i].w)) continue;
      for (let n = 2; n <= maxWords && i + n <= toks.length; n++) {
        const span = toks.slice(i, i + n);
        // no commas or dashes inside a phrase
        const gap = chunk.body.slice(span[n - 2].e, span[n - 1].s);
        if (!/^[\s-]+$/.test(gap)) break;
        if (FILLER.has(span[n - 1].w)) break;
        if (!isContent(span[n - 1].w)) continue;
        const content = span.filter((x) => isContent(x.w));
        const inner = n - content.length;
        if (content.length < 2 || inner > (n >= 4 ? 2 : 1)) continue;
        let sum = 0;
        for (const c of content) sum += 1.5 + Math.min(c.w.length, 8) / 8 + Math.min((tf.get(c.w) || 1) - 1, 3) * 0.7;
        const score = sum / Math.pow(content.length, 0.55) - inner * 0.4 - (n > 3 ? 0.3 * (n - 3) : 0);
        cands.push({ score, i, n, s: span[0].s, e: span[n - 1].e, set: new Set(content.map((c) => c.w)) });
      }
    }
    cands.sort((a, b) => b.score - a.score);

    const want = Math.max(1, Math.round(toks.length / 12));
    const taken = [];
    for (const c of cands) {
      if (taken.length >= want) break;
      if (c.score < 2.2) break;
      if (taken.some((x) => c.i < x.i + x.n && x.i < c.i + c.n)) continue;
      if (overlaps(c.set)) continue;
      taken.push(c);
      picked.push({ ...c, pos: chunk.start + c.s, text: chunk.body.slice(c.s, c.e) });
    }
  }

  picked.sort((a, b) => a.pos - b.pos);
  return picked.map((p) => ({ text: p.text, key: keyOf(p.text), pos: p.pos }));
}
