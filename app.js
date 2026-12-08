import { extract, keyOf } from './extract.js';
import { ACCENTS, DEFAULT_ACCENT } from './tokens.js';
import { askWithKey, providerOf, PROVIDERS } from './byok.js';
import { tidyPage } from './notes.js';

// Inside the Mac app (desktop/), where the model is chosen in Settings and can run on the Mac itself.
const IN_APP = /Electron/.test(navigator.userAgent);
// Your own key, when it's the one to use: always on the web; in the app, only when that's what Settings says.
function keyNow() { const k = pref('spill.key', ''); return IN_APP && pref('spill.use', k ? 'key' : 'mac') !== 'key' ? '' : k; }

// Phrase colours live in style.css as --p0..--p5, so each look can restate them.
const hue = (p) => `var(--p${parseInt(p.id.slice(1), 10) % 6})`;
const STORE = 'spill.v1';
const T_OUT = 170;                                   // matches --t-out in style.css
const phone = matchMedia('(max-width: 760px)');      // matches the phone block in style.css
const still = matchMedia('(prefers-reduced-motion: reduce)');
const buzz = (ms = 8) => { try { if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(ms); } catch {} };
const SAMPLE = `Okay so the thing I keep coming back to is that our onboarding is too long. People sign up excited and then we make them fill out like six screens before they see anything real.
I think the first win has to happen in under a minute. Show them the thing working with fake data if we have to.
The other piece is that nobody reads the tooltips. We wrote all this helper copy and it just gets dismissed, so the product has to teach by doing, not by telling.
And honestly I'd rather cut features than explain them. If a setting needs a paragraph to justify it then maybe it shouldn't be a setting.
The last thing is the empty states. Right now a blank dashboard feels like a dead end, and it should feel like an invitation.`;

// The sample's themes and ideas are saved here rather than asked for, so trying the sample never
// calls the model. `line` is the sample line each idea first appears in, so they land as it's "said".
const SAMPLE_THEMES = [
  { name: 'time to value', ideas: [
    { line: 0, label: 'onboarding is too long', cues: ['onboarding', 'too long', 'six screens', 'sign up', 'fill out', 'forms'] },
    { line: 1, label: 'first win under a minute', cues: ['first win', 'under a minute', 'fake data', 'sample data', 'see it working'] }] },
  { name: 'teaching by doing', ideas: [
    { line: 2, label: 'nobody reads the tooltips', cues: ['tooltips', 'helper copy', 'dismissed', 'hints', 'ignored'] },
    { line: 2, label: 'teach by doing, not by telling', cues: ['teach by doing', 'show don\'t tell', 'learn by using', 'hands-on'] }] },
  { name: 'simplicity', ideas: [
    { line: 3, label: 'rather cut features than explain them', cues: ['cut features', 'fewer features', 'remove', 'trim'] },
    { line: 3, label: 'a setting that needs a paragraph', cues: ['setting', 'settings', 'paragraph', 'justify', 'options'] }] },
  { name: 'empty states', ideas: [
    { line: 4, label: 'blank dashboard feels like a dead end', cues: ['blank dashboard', 'dead end', 'blank screen', 'empty state'] },
    { line: 4, label: 'should feel like an invitation', cues: ['invitation', 'inviting', 'welcome', 'next step'] }] },
];
// …and the piece the speaker might then write from them, in their own words: no headings echoing the
// themes, just prose that touches every idea, so trying the sample shows the whole loop honestly.
const SAMPLE_DRAFT = [
  '<h1>The first five minutes</h1>',
  '<p>We lose most new people before they’ve seen anything. They sign up curious, and we hand them forms: name, team, role, goals, six screens of it. By the time the product appears, the curiosity has gone.</p>',
  '<p>So the first thing to fix is time. Someone should see it working within a minute of arriving, even if that means running it on sample data until theirs is in.</p>',
  '<p>We also explain too much. The tooltips get ignored, and honestly I don’t blame anyone. People learn by using things, so the product should be hands-on from the first click and let the result do the explaining.</p>',
  '<p>Some of what we explain shouldn’t exist at all. I’d sooner trim a feature than write a guide to it, and if one of our settings needs a paragraph to justify itself, that’s the answer.</p>',
  '<p>And when there’s nothing there yet, the page shouldn’t feel like a dead end. An empty state is the best moment we get to say welcome and point to one clear next step.</p>',
];
let sampling = false;   // true while the transcript is exactly the sample (or the start of it)
const stillSample = () => sampling && SAMPLE.startsWith(state.transcript.trim());

const $ = (id) => document.getElementById(id);
const el = {
  rail: $('rail'), list: $('phrases'), transcript: $('transcript'), interim: $('interim'),
  draft: $('draft'), fmt: $('fmt'), lines: $('lines'), mic: $('mic'), status: $('status'),
  count: $('count'), tally: $('tally'), sample: $('sample'), add: $('add'), addInput: $('addInput'),
  copy: $('copy'), said: $('saidMirror'), sheet: $('sheet'), grab: $('grab'), peek: $('peek'), body: $('sheetBody'),
  stage: document.querySelector('.stage'),
};

/* ---------- notes ----------
   Up to three notes, kept in this browser. `state` is always the open note. */
const NOTES = 'spill.notes', MAX_NOTES = 3;
const blankNote = () => ({ id: 'n' + Date.now().toString(36), created: Date.now(), updated: Date.now(),
  transcript: '', draft: '', draftHTML: '', phrases: [], themes: [], removed: [], mode: 'spill', seq: 0, tseq: 0 });
let book;
try { book = JSON.parse(localStorage.getItem(NOTES) || 'null'); } catch {}
if (!book || !Array.isArray(book.notes) || !book.notes.length) {
  // First run of multiple notes: bring the single saved note across.
  let old = null; try { old = JSON.parse(localStorage.getItem(STORE) || 'null'); } catch {}
  const first = { ...blankNote(), ...(old || {}) };
  book = { current: first.id, notes: [first] };
}
for (const n of book.notes) { n.themes ||= []; n.tseq ||= 0; n.removed ||= []; n.id ||= 'n' + Math.random().toString(36).slice(2, 8); }
let state = book.notes.find((n) => n.id === book.current) || book.notes[0];

// ?home is a scratch first page for trying the start over and over: it always opens on the first
// page, and nothing done there is saved, so it never touches your notes and a reload starts it fresh.
let scratch = new URLSearchParams(location.search).has('home') || location.pathname === '/home';
let saveT;
const save = () => { clearTimeout(saveT); saveT = setTimeout(() => {
  state.updated = Date.now(); book.current = state.id;
  if (document.activeElement !== $('noteTitle')) $('noteTitle').textContent = titleOf(state);
  if (!scratch) try { localStorage.setItem(NOTES, JSON.stringify(book)); } catch {}   // /home keeps nothing, but its title still updates
}, 250); };
const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
// A hidden textarea (a note opened from the library, or while Write is showing) measures as nothing,
// so it is only sized when it's on screen, and sized again whenever its width changes, including
// the moment it reappears.
const grow = (ta) => { if (!ta.offsetParent) return; ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; };
const growOnShow = new ResizeObserver((entries) => { for (const e of entries) {
  const w = Math.round(e.contentRect.width); if (w && w !== e.target._w) { e.target._w = w; grow(e.target); }
} });
growOnShow.observe(el.transcript);

/* ---------- status: one line, next to what you said ---------- */
const msg = { mic: '', picker: '' };
// One line speaks for the page. With nothing said yet, it's the placeholder itself; once there's text,
// it's the quiet line just under it (where words in progress appear). Never two lines at once.
const HINT = 'Press the mic and talk, or type here. Don’t tidy it up.';
function status(kind, text) {
  msg[kind] = text;
  const m = msg.mic || msg.picker;
  el.status.textContent = m;
  el.transcript.placeholder = m ? (msg.mic ? m.replace(/\.?$/, '') + ', or type here.' : m) : HINT;
  el.interim.dataset.msg = m;
  if (typeof showPeek === 'function') showPeek();
  refreshBlank();
}

// A transition the browser skips (tab hidden, another one starting) still applies its change; don't report it as an error.
const quiet = (vt) => { vt.ready.catch(() => {}); vt.updateCallbackDone.catch(() => {}); vt.finished.catch(() => {}); return vt; };

/* ---------- the blank note ----------
   Nothing said, typed or picked yet: show the poster instead of an empty workspace. */
let typing = false, listening = false, blank = null, travelling = false;
function refreshBlank(now = false) {
  const b = state.mode === 'spill' && !typing && !listening && !msg.mic && !state.transcript.trim() && !state.phrases.length;
  if (b === blank) return;
  const first = blank === null; blank = b;
  if (b) try { showStart(); } catch {}   // before the voice is known at load, showVoice() does it
  const apply = () => {
    document.body.classList.toggle('blank', b);
    // Leaving the first page, the controls arrive with a short rise rather than blinking on.
    if (!b && !first) { document.body.classList.add('controls-in'); setTimeout(() => document.body.classList.remove('controls-in'), 1000); }
  };
  // A hidden tab can't run a view transition, and the browser may drop the change with it; apply directly there.
  if (first || travelling || document.hidden || !document.startViewTransition || (now && b)) { apply(); return null; }
  // Leaving the first page is one gesture: the page lifts away, then the working view settles in under
  // it and the controls rise. Coming back to it is a plain crossfade.
  const root = document.documentElement;
  if (!b) { root.classList.add('from-first'); clearTimeout(refreshBlank.t); }
  const vt = quiet(document.startViewTransition(apply));
  if (!b) vt.finished.finally(() => { refreshBlank.t = setTimeout(() => root.classList.remove('from-first'), 400); });
  return vt;
}

/* ---------- the flame in the header ----------
   Each dot knows how far it sits from the flame's blue heart, so a hover can light them in order:
   the heart first, then outward (about 9ms per unit of distance, ~0.3s to the tip); cooling runs the
   other way at two thirds the pace. */
{
  // the "gathering" flame under the ideas is the same mark, so it lights the same way
  document.querySelector('.kindling-mark').innerHTML = document.querySelector('.wm-flame').innerHTML;
  const dots = [...document.querySelectorAll('.wm-flame circle, .kindling-mark circle')];
  const dist = dots.map((c) => Math.hypot(+c.getAttribute('cx') - 24, +c.getAttribute('cy') - 35));
  const far = Math.max(...dist);
  dots.forEach((c, i) => {
    c.style.setProperty('--in', Math.round(dist[i] * 9)); c.style.setProperty('--out', Math.round((far - dist[i]) * 6));
    c.style.setProperty('--grow', Math.round(dist[i] * 30));   // gathering: the catch spreads slowly, ~0.9s heart to tip
  });
}

/* ---------- the flame hears you ----------
   While the mic is on, the header flame is dim but for its blue heart, and as you speak its dots catch
   from the heart outward with how loud you are, then fall back over about a second when you pause. Your
   own speech-to-text measures loudness (startRecording); the browser's own voice only says when it has
   caught words, so each one it catches rekindles the flame. */
const hearing = (() => {
  const dots = [...document.querySelectorAll('.wm-flame g[fill="currentColor"] circle')]
    .sort((a, b) => a.style.getPropertyValue('--grow') - b.style.getPropertyValue('--grow'));
  let level = 0, shown = -1, raf = 0, last = 0;
  const show = (n) => { if (n !== shown) { dots.forEach((c, i) => c.classList.toggle('heard', i < n)); shown = n; } };
  const frame = (t) => {
    level = Math.max(0, level - (last ? t - last : 16) / 1000); last = t;   // falls back slowly
    show(Math.round(level * dots.length));
    raf = listening ? requestAnimationFrame(frame) : 0;
  };
  return {
    on(v) {
      document.body.classList.toggle('hearing', v);
      if (v && !raf) { last = 0; raf = requestAnimationFrame(frame); }
      if (!v) { level = 0; show(0); }
    },
    level(v) { level = Math.max(level, Math.min(1, v)); },   // catches at once
  };
})();

/* ---------- the flame on the first page ----------
   Its dots rise into place from the bottom row up. Then the flame burns from its own tip: one of its top
   dots breaks off and licks upward, flickering and shrinking as it dies, like a flake of flame; behind it
   the empty place stays dark a moment and then catches again. Only the mark's own dots ever move. */
document.querySelectorAll('.hero-mark circle').forEach((c) => c.style.setProperty('--y', c.getAttribute('cy')));
(() => {
  const svg = document.querySelector('.hero-mark');
  if (!svg || !svg.animate) return;
  const ns = 'http://www.w3.org/2000/svg';
  const tips = [...svg.querySelectorAll('circle')]
    .filter((c) => +c.getAttribute('cy') <= 16 || (+c.getAttribute('cx') >= 36 && +c.getAttribute('cy') <= 20))
    .sort((p, q) => +p.getAttribute('cy') - +q.getAttribute('cy'));
  const wisps = document.createElementNS(ns, 'g'); wisps.setAttribute('class', 'wisps'); svg.appendChild(wisps);
  const busy = new Set();
  const burn = () => {
    const free = tips.filter((t) => !busy.has(t)); if (!free.length) return;
    const dot = free[Math.floor(Math.random() ** 1.8 * free.length)];   // mostly the highest dots
    busy.add(dot);
    // the dot itself leaves: its place goes dark at once and it licks upward, flickering as it goes,
    // quick off the flame and slowing as it dies, like a flake of flame breaking off
    const fill = dot.parentNode.getAttribute('fill');
    const rise = 20 + Math.random() * 10, lean = (Math.random() - .5) * 7, ms = 1300 + Math.random() * 700;
    const w = dot.cloneNode(); w.removeAttribute('style'); w.removeAttribute('class'); w.setAttribute('fill', fill);
    wisps.appendChild(w);
    // one smooth path: straight up off the flame, easing out, bending gently to one side as it slows
    w.animate([
      { transform: 'translate(0, 0) scale(1)' },
      { transform: `translate(${(lean * .25).toFixed(2)}px, ${(-rise * .62).toFixed(2)}px) scale(.7)`, offset: .45 },
      { transform: `translate(${lean.toFixed(2)}px, ${(-rise).toFixed(2)}px) scale(.25)` },
    ], { duration: ms, easing: 'cubic-bezier(.2, .6, .35, 1)', fill: 'both' });
    // and a flicker that's uneven, not a beat: a few dips at random moments, dimming overall as it dies
    const marks = [0, ...Array.from({ length: 4 }, () => .12 + Math.random() * .7).sort(), 1];
    w.animate(marks.map((k, i) => ({ offset: k, opacity: i === 0 ? 1 : i === marks.length - 1 ? 0 : ((1 - k * .7) * (.55 + Math.random() * .45)).toFixed(2) })),
      { duration: ms, easing: 'ease-in-out', fill: 'both' }).onfinish = () => w.remove();
    // its place stays dark while the flake is still bright above it, then catches again
    const gone = ms * .7 + 150 + Math.random() * 300;
    dot.animate([{ opacity: 0, transform: 'scale(.3)' }, { opacity: 0, transform: 'scale(.3)', offset: gone / (gone + 500) }, { opacity: 1, transform: 'scale(1)' }],
      { duration: gone + 500, easing: 'cubic-bezier(.22, 1, .36, 1)' }).onfinish = () => busy.delete(dot);
  };
  let timer = 0;
  const run = () => {
    const go = document.body.classList.contains('blank') && !document.hidden && !still.matches;   // reduced motion read live
    if (go && !timer) timer = setInterval(() => { burn(); if (Math.random() < .2) setTimeout(burn, 160); }, 900);
    if (!go && timer) { clearInterval(timer); timer = 0; }
  };
  setTimeout(() => { run(); new MutationObserver(run).observe(document.body, { attributes: true, attributeFilter: ['class'] }); document.addEventListener('visibilitychange', run); still.addEventListener('change', run); }, 1200);
})();

/* ---------- phrases ---------- */
// A group's count rides on its last word, so if the name wraps the count wraps with that word.
const themeLabel = (name) => { const m = esc(name).match(/^(.*?)(\S+)$/s); return `${m ? m[1] : ''}<span class="tn-last">${m ? m[2] : esc(name)}<span class="theme-count"></span></span>`; };
// Ideas read as notes, not sentences: start lower-case unless the first word is I or an acronym.
const tidy = (t) => { t = t.trim(); const w = t.split(/\s/)[0]; return /^(I|I'[a-z]+|[A-Z0-9]{2,})$/.test(w) ? t : t[0].toLowerCase() + t.slice(1); };
// A theme is the subject a group of ideas sits under, named one level up from what was said.
function themeFor(name) {
  const key = keyOf(name); if (!key) return null;
  let t = state.themes.find((x) => x.key === key);
  if (!t) { t = { id: 't' + state.tseq++, name: tidy(name), key }; state.themes.push(t); }
  return t.id;
}
// A phrase is an idea on the page: its label, plus cues (from the model) that count as covering it in the draft.
function addPhrase(text, manual = false, cues = [], theme = null) {
  const key = keyOf(text);
  if (!key || state.phrases.some((p) => p.key === key)) return false;
  if (!manual && state.removed.includes(key)) return false;
  state.phrases.push({ id: 'p' + state.seq, text: tidy(text), key, cues: cues.map(keyOf).filter((c) => c && c !== key), theme, ticked: false });
  state.seq++; buzz();
  return true;
}

function pullLocal(includeTail) {
  let added = 0;
  for (const p of extract(state.transcript, { includeTail })) if (addPhrase(p.text)) added++;
  if (added) { renderPhrases(true); sync(); }
  save();
}

// Phrase picking goes to the model when one is connected (/api/extract);
// otherwise, or if a call fails, the local picker in extract.js covers it.
let model = 'unknown';          // 'unknown' | 'on' | 'off'
const gatheredOf = (n) => n.gathered ?? (n.phrases.length ? n.transcript.trim() : '');   // older notes: ideas mean it was read
let asked = gatheredOf(state), inFlight = false, again = false, pullT;   // what the model last read for this note
// What's on the page, grouped the way the model should see it.
function pageNow() {
  const out = state.themes.map((t) => ({ name: t.name, ideas: state.phrases.filter((p) => p.theme === t.id).map((p) => p.text) }));
  const loose = state.phrases.filter((p) => !p.theme).map((p) => p.text);
  if (loose.length) out.push({ name: '', ideas: loose });
  return out.filter((t) => t.ideas.length);
}
// While the model is gathering, the flame shows it: under the ideas, where the new ones will land, a small
// flame catches light from its blue heart outward, again and again, and the flame in the header does the
// same. Both settle the moment the ideas arrive.
// The same pill then says what was gathered and what's next, with the flame lit and still, before the page
// moves on to Write. The flame works for as long as anything is: the model reading, or the gathering beat
// that follows talking (afterTalk), which holds even when the ideas are found at once.
const busy = new Set(); let gatheredLine = '';
function kindle() {
  const k = $('kindling'), on = busy.size > 0;
  document.body.classList.toggle('thinking', on);
  k.classList.toggle('done', !on && !!gatheredLine);
  k.querySelector('span').textContent = on || !gatheredLine ? 'Gathering your thoughts…' : gatheredLine;
  k.hidden = !on && !gatheredLine;
}
function thinking(on, why = 'model') { if (on) busy.add(why); else busy.delete(why); kindle(); }
function handOff(line) { gatheredLine = line; kindle(); }
async function pullModel() {
  const text = state.transcript.trim();
  if (!text || text === asked) return;
  if (inFlight) { again = true; return; }
  inFlight = true; asked = text; status('picker', ''); thinking(true);
  try {
    let themes;
    const key = keyNow();
    if (key) {
      // your own key: the browser asks the provider itself, and Kindling's server is never involved
      try { themes = await askWithKey({ key, model: pref('spill.keyModel', ''), text: text.slice(-12000), page: tidyPage(pageNow()) }); }
      catch (e) {
        if (e.kind === 'busy') { asked = ''; status('picker', 'Busy. Phrases will catch up in a moment.'); return; }
        if (e.kind === 'refused') throw Object.assign(new Error('refused'), { refused: true });
        throw Object.assign(new Error(e.kind), { off: e.kind === 'unreachable' });
      }
    } else {
      const r = await fetch('/api/extract', {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-access-code': pref('spill.access', '') },
        body: JSON.stringify({ text: text.slice(-12000), page: pageNow() }),
      });
      if (r.status === 401) throw Object.assign(new Error('locked'), { off: true, locked: true });
      if ([503, 404, 405, 501, 403].includes(r.status)) throw Object.assign(new Error('off'), { off: true });
      if (r.status === 429) { asked = ''; status('picker', 'Busy. Phrases will catch up in a moment.'); return; }
      if (!r.ok) throw new Error('failed');
      ({ themes = [] } = await r.json());
    }
    model = 'on'; status('picker', '');
    let added = 0;
    for (const t of themes) {
      const tid = themeFor(t.name);
      for (const i of t.ideas || []) if (addPhrase(i.label, false, i.cues || [], tid)) added++;
    }
    if (added) { renderPhrases(true); sync(); }
    state.gathered = text;                          // so opening this note again doesn't ask about the same words
    save();
  } catch (e) {
    if (e.refused) { model = 'off'; status('picker', 'Your key was refused. Check it in Settings.'); }
    else if (e.locked) { model = 'off'; status('picker', 'No model here yet. Add your own key in Settings.'); nudgeKey(); }
    else if (e.off || model === 'unknown') { model = 'off'; status('picker', keyNow() ? 'No model connected. Using the basic picker.' : ''); if (!keyNow()) nudgeKey(); }   // without a key, the pill says it once
    else status('picker', 'Model didn’t answer. Used the basic picker.');
    pullLocal(true);
  } finally {
    inFlight = false; thinking(false);
    if (again) { again = false; pullModel(); }      // turns it back on only if it actually asks again
  }
}
function pull(includeTail, wait = 900) {
  if (stillSample()) return;                    // the sample's ideas are already known
  if (model === 'off') return busy.has('beat') ? undefined : pullLocal(includeTail);   // after talking, the last ideas wait for the gathering beat (afterTalk)
  if (!includeTail) return;                    // wait for a finished thought before spending a call
  clearTimeout(pullT); pullT = setTimeout(pullWhenQuiet, listening ? PAUSE_TO_GATHER : wait); save();
}
// While you're talking, the model reads only at a real pause (2.5s of quiet), not after every phrase:
// talking stays talking, a long session still gathers as it goes, and a model on your own machine keeps up.
// Stopping the mic gathers at once (afterTalk).
const PAUSE_TO_GATHER = 2500;
let spokeLast = 0;
function pullWhenQuiet() {
  const quiet = performance.now() - spokeLast;
  if (listening && quiet < PAUSE_TO_GATHER) { pullT = setTimeout(pullWhenQuiet, PAUSE_TO_GATHER - quiet + 50); return; }
  pullModel();
}

const rendered = new Set();
// Ideas sit under their themes, themes in the order they came up; ideas with no theme come last.
function ordered() {
  const out = [];
  for (const t of state.themes) {
    const ideas = state.phrases.filter((p) => p.theme === t.id);
    if (ideas.length) out.push({ theme: t, ideas });
  }
  const loose = state.phrases.filter((p) => !p.theme || !state.themes.some((t) => t.id === p.theme));
  if (loose.length) out.push({ theme: null, ideas: loose });
  return out;
}
function renderPhrases(added = false) {
  const editable = state.mode === 'spill';      // Spill edits phrases, Write places them
  let fresh = 0;                                // new ones land one after another, 70ms apart
  const land = (id) => (rendered.has(id) ? '' : `--land:${Math.min(fresh++, 10) * 70}ms;`);
  const idea = (p) => `
    <li class="phrase ${rendered.has(p.id) ? 'settled' : ''}" data-id="${p.id}" style="${land(p.id)}--c:${hue(p)}; view-transition-name:${p.id}">
      <button class="dot" aria-label="Mark as covered"><svg viewBox="0 0 10 10"><path d="M1.5 5.2l2.3 2.3 4.7-5" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
      <span class="label" ${editable ? 'contenteditable="plaintext-only" spellcheck="false"' : 'role="button" tabindex="0"'}>${esc(p.text)}</span>
      <button class="remove" aria-label="Remove phrase">×</button>
    </li>`;
  const groups = ordered();
  el.list.classList.toggle('grouped', groups.some((g) => g.theme));
  el.list.innerHTML = groups.map((g) => (g.theme
    ? `<li class="theme ${rendered.has(g.theme.id) ? 'settled' : ''}" data-theme="${g.theme.id}" data-id="${g.theme.id}" style="${land(g.theme.id)}view-transition-name:${g.theme.id}"><span class="theme-name">${themeLabel(g.theme.name)}</span></li>`
    : '') + g.ideas.map(idea).join('')).join('');
  state.themes.forEach((t) => rendered.add(t.id));
  state.phrases.forEach((p) => rendered.add(p.id));
  weigh(); refreshBlank(); paintSaid();
  const last = el.list.lastElementChild;
  if (added && last && state.mode === 'spill') last.scrollIntoView({ block: 'nearest', behavior: still.matches ? 'auto' : 'smooth' });
}

// How much you said about each idea: its label and cues counted across everything you said.
// Ideas you kept returning to get .w3, passing ones .w1. If nothing stands out yet, all stay big.
// What you said, with the words each idea was drawn from tinted. Ideas new since the last paint sweep in.
const painted = new Set();
function paintSaid() {
  // Each idea tints at most its two strongest spans (its own label first, then its longest cues), so the
  // tint points at the source without painting half the paragraph.
  const text = state.transcript, toks = tokens(text), taken = [];
  const overlaps = (c) => taken.some((t) => c.s < t.e && t.s < c.e);
  for (const p of state.phrases) {
    const keys = [p.key, ...[...(p.cues || [])].sort((a, b) => b.split(' ').length - a.split(' ').length)];
    let n = 0;
    for (const k of keys) {
      for (const m of findAll(toks, k)) if (n < 2 && !overlaps(m)) { taken.push({ id: p.id, ...m }); n++; }
      if (n >= 2) break;
    }
  }
  taken.sort((a, b) => a.s - b.s);
  const order = state.phrases.map((p) => p.id).filter((id) => !painted.has(id));   // new ideas, in list order
  let html = '', at = 0;
  for (const t of taken) {
    const fresh = order.indexOf(t.id);
    // the source words sweep in shrinking steps (0, 40, 70, 90, 100ms); from the sixth on they arrive with the fifth
    html += esc(text.slice(at, t.s)) + `<mark data-id="${t.id}"${fresh >= 0 ? ` class="fresh" style="--d:${[0, 40, 70, 90, 100][Math.min(fresh, 4)]}ms"` : ''}>${esc(text.slice(t.s, t.e))}</mark>`;
    at = t.e;
  }
  el.said.innerHTML = html + esc(text.slice(at)) + ' ';
  state.phrases.forEach((p) => painted.add(p.id));
}

function weigh() {
  const toks = tokens(state.transcript);
  const counts = state.phrases.map((p) => [p.key, ...(p.cues || [])].reduce((n, k) => n + findAll(toks, k).length, 0));
  const max = Math.max(0, ...counts);
  state.phrases.forEach((p, i) => {
    const li = el.list.querySelector(`[data-id="${p.id}"]`); if (!li) return;
    const r = max < 3 ? 1 : counts[i] / max;
    const w = r >= .6 ? 3 : r >= .3 ? 2 : 1;
    li.classList.remove('w1', 'w2', 'w3'); li.classList.add('w' + w);
  });
}

const phraseOf = (node) => { const li = node.closest('.phrase'); return li && state.phrases.find((x) => x.id === li.dataset.id); };

el.list.addEventListener('click', (e) => {
  const p = phraseOf(e.target); if (!p) return;
  if (e.target.closest('.dot')) { p.ticked = !p.ticked; buzz(); sync(); save(); return; }
  if (state.mode === 'write' && phone.matches && canvas?.split) {
    // On a phone's split a tap on a used idea draws its line to its words; a second tap goes there. An idea
    // not used yet has nowhere to point, so it's placed at the cursor.
    const mark = el.draft.querySelector(`mark[data-id="${p.id}"]`);
    if (mark && focusId !== p.id) return focusIdea(p.id);
    canvas.close();                                   // the page grows back with those words in the middle (see canvas)
    if (!mark) setTimeout(() => insertPhrase(p), T_OUT + 80);
    return;
  }
  if (state.mode === 'write') return insertPhrase(p);
  if (e.target.closest('.remove')) {
    const li = e.target.closest('.phrase');
    state.removed.push(p.key);
    state.phrases = state.phrases.filter((x) => x !== p);
    li.classList.add('leaving');                 // fades out, then the list closes up
    setTimeout(() => { renderPhrases(); sync(); }, T_OUT);   // reduced motion keeps the fade, so the wait stays
    save();
  }
});
// Placing a phrase must not steal focus from the draft (on a phone that would drop the keyboard).
el.list.addEventListener('mousedown', (e) => { if (state.mode === 'write') e.preventDefault(); });
function insertPhrase(p) {
  if (!ed) return;
  ed.insert(p.text); buzz();
  const li = el.list.querySelector(`.phrase[data-id="${p.id}"]`);   // the chip answers the tap
  if (li) { li.classList.remove('placed'); void li.offsetWidth; li.classList.add('placed'); setTimeout(() => li.classList.remove('placed'), 300); }
}
el.list.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || !e.target.matches('.label')) return;
  e.preventDefault();
  if (state.mode === 'write') insertPhrase(phraseOf(e.target)); else e.target.blur();
});
el.list.addEventListener('focusout', (e) => {
  if (!e.target.matches('.label[contenteditable]')) return;
  const p = phraseOf(e.target); if (!p) return;
  const text = e.target.textContent.trim(), key = keyOf(text);
  if (key !== p.key) state.removed.push(p.key);   // so the original wording isn't pulled back in
  if (!key) { state.phrases = state.phrases.filter((x) => x !== p); renderPhrases(); }
  else { p.text = text; p.key = key; }
  sync(); save();
});
el.add.addEventListener('submit', (e) => {
  e.preventDefault();
  if (addPhrase(el.addInput.value, true)) { renderPhrases(true); sync(); save(); }
  el.addInput.value = '';
});

/* ---------- matching the draft against phrases ---------- */
/* ---------- matching what you wrote against ideas and themes ----------
   Forgiving on purpose: word forms are folded (teach / teaching, product / products, simple / simplicity),
   small words are skipped, and a word or two may sit between the ones that matter ("teach our product"). */
const SMALL = new Set('a an the of to and or but for in on at with by is are was be been it its this that these those our your my their as from into so'.split(' '));
const stem = (w) => w.toLowerCase().replace(/’/g, "'").replace(/'s$/, '')
  .replace(/ies$/, 'y').replace(/(es|s)$/, '')                       // plural first: settings -> setting
  .replace(/(ing|ed|ly|ity|ness|ment|ful)$/, '').replace(/e$/, '');   // then the ending: setting -> sett
const same = (a, b) => a === b || (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a)) && Math.min(a.length, b.length) >= 5);
function tokens(text) {
  const out = [], re = /[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu; let m;
  while ((m = re.exec(text))) out.push({ s: m.index, e: m.index + m[0].length, w: stem(m[0]) });
  return out;
}
const wordsOf = (key) => { const all = key.split(' ').filter(Boolean); const big = all.filter((w) => !SMALL.has(w)); return (big.length ? big : all).map(stem); };
// Every place a key shows up in the text, as [start, end] spans.
function findAll(toks, key) {
  const want = wordsOf(key), out = [];
  if (!want.length) return out;
  for (let i = 0; i < toks.length; i++) {
    if (!same(toks[i].w, want[0])) continue;
    let j = i, ok = true;
    for (let k = 1; k < want.length && ok; k++) {
      ok = false;
      for (let t = j + 1; t <= Math.min(j + 3, toks.length - 1); t++) if (same(toks[t].w, want[k])) { j = t; ok = true; break; }
    }
    if (ok) out.push({ s: toks[i].s, e: toks[j].e });
  }
  return out;
}

// Which ideas and themes your draft covers, and where: every spot any of them shows up, then each
// takes its earliest spot nobody else has. The editor turns the spans into underlines.
function matchDraft(text, phrases = state.phrases) {
  const toks = tokens(text), cands = [];
  for (const p of phrases) for (const k of [p.key, ...(p.cues || [])]) for (const m of findAll(toks, k)) cands.push({ id: p.id, color: hue(p), ...m, idea: 1 });
  // Themes are never matched in the draft: only ideas connect to your words. A theme completes when all its ideas do.
  cands.sort((a, b) => a.s - b.s || b.idea - a.idea || (b.e - b.s) - (a.e - a.s));
  const taken = [], matched = new Set();
  for (const c of cands) {
    if (matched.has(c.id) || taken.some((t) => c.s < t.e && t.s < c.e)) continue;
    taken.push({ ...c, cls: c.idea ? '' : 'of-theme' }); matched.add(c.id);
  }
  return { taken, matched };
}
let quietSync = true;   // the first paint of a note shows its state without animating it
let usedBefore = new Set(), lastMatch = { taken: [], matched: new Set() }, editing = false;
function sync() {
  if (ed && !editing) ed.refresh();                // redraws underlines; the editor calls matchDraft
  else if (!ed) lastMatch = matchDraft(state.draft);
  const { matched } = lastMatch;

  let used = 0;
  const caught = [], writing = document.body.dataset.mode === 'write';
  for (const li of el.list.children) {
    const p = state.phrases.find((x) => x.id === li.dataset.id);
    if (!p) continue;
    const on = matched.has(p.id) || p.ticked;
    if (on) used++;
    if (on && writing && !quietSync && !usedBefore.has(p.id)) caught.push(li);
    li.classList.toggle('used', on);
    li.querySelector('.dot').setAttribute('aria-pressed', on);
  }
  usedBefore = new Set([...matched, ...state.phrases.filter((p) => p.ticked).map((p) => p.id)]);
  for (const h of el.list.querySelectorAll('.theme')) {
    const mine = state.phrases.filter((p) => p.theme === h.dataset.theme), done = mine.filter((p) => usedBefore.has(p.id)).length;
    h.querySelector('.theme-count').textContent = `${done}/${mine.length}`;
    h.classList.toggle('done', mine.length > 0 && done === mine.length);
    h.classList.toggle('touched', matched.has(h.dataset.theme));
  }
  const total = state.phrases.length, all = total > 0 && used === total;
  el.count.textContent = total ? (all ? `All ${total} used` : `${used} of ${total} used`) : '';
  el.tally.textContent = total ? `${used}/${total}` : '';
  el.count.classList.toggle('all', all); el.tally.classList.toggle('all', all);
  paintEdge(usedBefore);
  caught.slice(0, 3).forEach((li, i) => setTimeout(() => spark(li), i * 90));
  queueLines();
}

/* An idea catches when your draft covers it: its dot swells a touch as it fills, and one spark breaks off
   it and rises, flickering and shrinking as it dies, the same flake the first page's flame sheds. */
function spark(li) {
  const dot = li.querySelector('.dot');
  if (!dot?.animate || still.matches || document.body.classList.contains('clean')) return;
  dot.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.2)', offset: .3 }, { transform: 'scale(1)' }],
    { duration: 480, easing: 'cubic-bezier(.22, 1, .36, 1)' });
  const s = document.createElement('i'); s.className = 'spark'; dot.appendChild(s);
  const rise = 18 + Math.random() * 8, lean = (Math.random() - .5) * 8, ms = 900 + Math.random() * 300;
  s.animate([
    { transform: 'translate(0, 0) scale(1)' },
    { transform: `translate(${(lean * .25).toFixed(1)}px, ${(-rise * .62).toFixed(1)}px) scale(.7)`, offset: .45 },
    { transform: `translate(${lean.toFixed(1)}px, ${-rise.toFixed(1)}px) scale(.25)` },
  ], { duration: ms, easing: 'cubic-bezier(.2, .6, .35, 1)', fill: 'both' });
  const marks = [0, ...Array.from({ length: 3 }, () => .12 + Math.random() * .7).sort(), 1];
  s.animate(marks.map((k, i) => ({ offset: k, opacity: i === 0 ? 1 : i === marks.length - 1 ? 0 : +((1 - k * .7) * (.55 + Math.random() * .45)).toFixed(2) })),
    { duration: ms, easing: 'ease-in-out', fill: 'both' }).onfinish = () => s.remove();
}

/* ---------- connector lines ----------
   Lines live in the gutter and never touch your prose. Each one leaves its idea, crosses the gutter,
   and ends in a small dot at the margin, level with the text line where you covered it; the underline
   in the draft says which words. They stay hairline-quiet, step back further while you type, and
   come forward only for the idea under your pointer. */
const paths = new Map();
// On a phone's split only one idea's line shows at a time: the one you tapped (or, in the sample, the one
// the draft just caught). All of them at once is a tangle at that size.
let focusId = null;
const focusStyle = document.head.appendChild(document.createElement('style'));
/* In focus: the tapped idea's words lit with the strong wash (the one the idea you're on takes, no underline:
   a red line under words reads as a typo), every other mark in the draft faded back to plain text, and at the
   page's edge only its dot. It holds from the tap, through the way back to the full page, until you tap the
   page, type, or scroll well away; then the rest fades back in. A rule, not classes: the editor redraws marks. */
let litId = null, litAt = 0;
function setLit(id) {
  litId = id; litAt = document.querySelector('.pane-write').scrollTop;
  focusStyle.textContent = id ? `
    #draft mark:not([data-id="${id}"]) { background: transparent !important; box-shadow: none !important; text-decoration-color: transparent !important; }
    #draft mark[data-id="${id}"] { background: color-mix(in srgb, var(--accent) 30%, transparent) !important;
      text-decoration: none !important; box-shadow: none !important; border-radius: 3px; }
    :root[data-dark] #draft mark[data-id="${id}"] { background: color-mix(in srgb, var(--accent) 38%, transparent) !important; }
    .edge i:not([data-id="${id}"]) { opacity: .15; }
    .edge i[data-id="${id}"] { transform: scale(1.8); background: var(--accent); box-shadow: none; }` : '';
}
const unfocus = () => { if (litId && !canvas?.split) setLit(null); };
document.querySelector('.pane-write').addEventListener('pointerdown', unfocus);
el.draft.addEventListener('keydown', unfocus);
document.querySelector('.pane-write').addEventListener('scroll', (e) => {
  if (litId && !canvas?.split && Math.abs(e.target.scrollTop - litAt) > el.stage.clientHeight * .9) setLit(null);
}, { passive: true });
function focusIdea(id) {
  focusId = id; hot(id); setLit(id);
  const mark = el.draft.querySelector(`mark[data-id="${id}"]`);
  // Scroll so the words sit where the full-size page will have them centred (in the miniature, a third of the
  // way down). Then any way back, a swipe included, just grows the page and they arrive in the middle.
  if (mark) toWords(mark, true, 360);
  queueLines();
}
// Centre a word on the page by scrolling the page itself (scrollIntoView would also scroll the clipped stage),
// whatever size the page is drawn at.
// `full` centres it for the full-size page you're about to return to, measured from the miniature now.
// `ms` glides there over that long on the --ease curve, so it can move as one with the page growing back.
function toWords(mark, full = false, ms = full ? 0 : 360) {
  const pane = document.querySelector('.pane-write'), stage = el.stage.getBoundingClientRect();
  const k = new DOMMatrixReadOnly(getComputedStyle(pane).transform).a || 1, m = mark.getBoundingClientRect();
  const from = pane.scrollTop, to = Math.max(0, from + (m.top + m.height / 2 - stage.top) / k - stage.height / (full ? 1 : k) / 2);
  cancelAnimationFrame(toWords.raf);
  if (!ms || still.matches) { pane.scrollTop = to; return; }
  const t0 = performance.now(), ease = (t) => 1 - Math.pow(1 - t, 4);   // close to --ease: quick off the mark, long settle
  const step = (now) => { const t = Math.min(1, (now - t0) / ms); pane.scrollTop = from + (to - from) * ease(t); if (t < 1) toWords.raf = requestAnimationFrame(step); };
  toWords.raf = requestAnimationFrame(step);
}
// A line draws itself once, when its idea is first covered. Scrolled away and back, it just fades in.
const drawn = new Set();
let linesQueued = false;
function queueLines() { if (!linesQueued) { linesQueued = true; requestAnimationFrame(() => { linesQueued = false; drawLines(); }); } }
const svg = (tag, cls) => { const n = document.createElementNS('http://www.w3.org/2000/svg', tag); if (cls) n.setAttribute('class', cls); return n; };
function drawLines() {
  if (travelling || (phone.matches && canvas?.moving)) return;   // geometry is mid-flight
  const live = new Set();
  if (state.mode === 'write' && (!phone.matches || (canvas?.split && !canvas.moving))) {  // on a phone, in the split
    const rail = el.rail.getBoundingClientRect(), margin = el.draft.getBoundingClientRect().left - 12, listRight = el.list.getBoundingClientRect().right;
    const pageEdge = el.draft.getBoundingClientRect().left - 3;   // on a phone's split, lines end at the page's edge, beside their words
    if (phone.matches) {
      // only once the page really is the miniature: measured while it's still moving, lines land in the paragraph
      const pane = document.querySelector('.pane-write'), want = parseFloat(getComputedStyle(el.stage).getPropertyValue('--ss')) || .62;
      if (Math.abs(new DOMMatrixReadOnly(getComputedStyle(pane).transform).a - want) > .01) { setTimeout(queueLines, 80); return; }
    }
    // First find every line to draw, so ideas that land on the same text line can share it neatly.
    const top = document.querySelector('.bar').getBoundingClientRect().bottom, floor = document.querySelector('.dock').getBoundingClientRect().top;
    const todo = [];
    for (const mark of el.draft.querySelectorAll('mark[data-id]')) {
      const li = el.list.querySelector(`[data-id="${mark.dataset.id}"]`), to = mark.getClientRects()[0];
      if (!li || !to) continue;
      const from = li.querySelector('.label, .theme-name').getBoundingClientRect(), cy = from.top + from.height / 2;
      if (cy < rail.top - 4 || cy > rail.bottom + 4) continue;
      if (phone.matches && mark.dataset.id !== focusId) continue;   // a phone shows the tapped idea's line only
      if (to.bottom < top || to.top > floor) continue;   // only words you can see: not under the header or behind the bar
      todo.push({ id: mark.dataset.id, cy, to, row: Math.round(to.top) });
    }
    // Ideas that land on the same text line stack their dots down the margin, centred on the line and in
    // the order their ideas sit in the list, so the curves fan in side by side instead of crossing.
    const rows = new Map();
    for (const t of todo) (rows.get(t.row) || rows.set(t.row, []).get(t.row)).push(t);
    for (const group of rows.values()) {
      group.sort((a, b) => a.cy - b.cy);
      const gap = Math.min(7, (group[0].to.height - 4) / Math.max(1, group.length - 1));
      group.forEach((t, i) => {
        // Every line leaves from the column's edge, so none cross the words.
        // on a phone's split the page is a miniature right beside the outline, so the line runs on into its words
        const sx = listRight + (phone.matches ? 2 : 8), ex = phone.matches ? pageEdge : margin, ey = t.to.top + t.to.height / 2 + (i - (group.length - 1) / 2) * gap, k = Math.max(16, (ex - sx) * 0.5);
        let g = paths.get(t.id);
        if (!g) {
          g = svg('g', 'link'); g.dataset.id = t.id;
          const ln = svg('path', 'ln'); ln.setAttribute('pathLength', '1');
          g.append(ln, svg('circle', 'end'));
          el.lines.appendChild(g); paths.set(t.id, g);
          if (drawn.has(t.id)) g.classList.add('seen'); else drawn.add(t.id);
          // on a phone the one line appears whole and fades in at once: waiting frames to draw it left its dot alone
          if (phone.matches) g.classList.add('seen', 'on');
          else requestAnimationFrame(() => requestAnimationFrame(() => g.classList.add('on')));
        }
        if (t.id === focusId) g.classList.add('hot');   // drawn after the tap: it is the line being pointed at, not one of the dimmed rest
        g.firstChild.setAttribute('d', `M${sx},${t.cy} C${sx + k},${t.cy} ${ex - k},${ey} ${ex},${ey}`);
        const dot = g.lastChild; dot.setAttribute('cx', ex); dot.setAttribute('cy', ey); dot.setAttribute('r', phone.matches ? 4 : 2.5);
        live.add(t.id);
      });
    }
  }
  const inDraft = new Set([...el.draft.querySelectorAll('mark[data-id]')].map((m) => m.dataset.id));
  for (const id of drawn) if (!inDraft.has(id)) drawn.delete(id);   // uncovered: next time it draws again
  for (const [id, g] of paths) if (!live.has(id)) {
    paths.delete(id);
    if (phone.matches) { g.remove(); continue; }   // one line at a time: the old one makes way at once
    g.classList.add('off');                        // fades, then goes
    setTimeout(() => g.remove(), T_OUT + 20);
  }
}
// The idea under the pointer brings its line and its words forward.
// Pointing at an idea lights up that idea everywhere. Pointing at a theme lights up the theme and
// every idea under it: their rows, the words they came from, their lines and underlines.
function hot(id) {
  const on = new Set(id ? [id] : []);
  if (id && state.themes.some((t) => t.id === id)) for (const p of state.phrases) if (p.theme === id) on.add(p.id);
  for (const g of paths.values()) g.classList.toggle('hot', on.has(g.dataset.id));
  for (const m of el.draft.querySelectorAll('mark[data-id]')) m.classList.toggle('hot', on.has(m.dataset.id));
  for (const m of el.said.querySelectorAll('mark')) m.classList.toggle('hot', on.has(m.dataset.id));
  for (const li of el.list.children) li.classList.toggle('hot', on.has(li.dataset.id));
  document.body.classList.toggle('linking', !!id);
}
// And the other way: pointing at underlined words in the draft finds their idea.
// Mouse only: on iPhone a touch that changes the page on 'hover' is taken as a hover, and the tap never arrives.
el.draft.addEventListener('pointerover', (e) => { if (e.pointerType !== 'mouse') return; const m = e.target.closest('mark[data-id]'); hot(m ? m.dataset.id : null); });
el.draft.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hot(null); });

// While you type, the page steps back; the pointer brings it back.
let restAt = { x: 0, y: 0 };
el.draft.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.key === 'Escape' || e.key.startsWith('Arrow')) return;
  document.body.classList.add('typing');
});
addEventListener('pointermove', (e) => {
  if (!document.body.classList.contains('typing')) { restAt = { x: e.clientX, y: e.clientY }; return; }
  if (Math.hypot(e.clientX - restAt.x, e.clientY - restAt.y) > 12) document.body.classList.remove('typing');
});
el.draft.addEventListener('focusout', () => document.body.classList.remove('typing'));
el.list.addEventListener('pointerover', (e) => { if (e.pointerType !== 'mouse') return; const li = e.target.closest('.phrase, .theme'); if (li) hot(li.dataset.id); });
el.list.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hot(null); });
// While you type, the lines step back; they return once you pause.
let typingT;
function typed() {
  document.body.classList.add('writing');
  clearTimeout(typingT); typingT = setTimeout(() => document.body.classList.remove('writing'), 1200);
}
let lastW = innerWidth;
addEventListener('scroll', queueLines, { passive: true });
addEventListener('resize', () => {
  if (innerWidth !== lastW) { lastW = innerWidth; grow(el.transcript); }   // a toolbar hiding isn't a resize
  queueLines();
});
el.rail.addEventListener('scroll', queueLines, { passive: true });
new ResizeObserver(queueLines).observe(el.stage);
new ResizeObserver(queueLines).observe(el.rail);
document.fonts?.ready.then(() => queueLines());

/* ---------- writing ---------- */
/* ---------- the draft editor ----------
   Rich text (headings, bold, italic, lists, quotes; Markdown shortcuts like **bold** and "- " work too),
   with the browser's own spell check. Loaded the first time you open Write, so Talk stays light. */
let ed = null, edLoading = null;
const paras = (t) => t.split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
function ensureEditor() {
  if (ed || edLoading) return edLoading;
  edLoading = import('./vendor/editor.js').then(({ createEditor }) => {
    ed = createEditor({
      element: el.draft,
      html: state.draftHTML || (state.draft ? paras(state.draft) : ''),
      placeholder: 'Write it your way. Use an idea and it connects itself.',
      decorate: (text) => { lastMatch = matchDraft(text); return lastMatch.taken; },
      onChange: (text, html) => {
        state.draft = text; state.draftHTML = html;
        editing = true; sync(); editing = false;
        typed(); save();
      },
    });
    ed.editor.on('selectionUpdate', placeFmt); ed.editor.on('blur', () => setTimeout(placeFmt, 0)); ed.editor.on('focus', placeFmt);
    ed.editor.on('transaction', () => { if (!fmtHidden()) markFmt(); });
    sync();
    return ed;
  });
  return edLoading;
}

// Formatting bar: appears over a selection (below it on a phone, where the system menu sits above).
const fmtHidden = () => el.fmt.hidden;
function markFmt() {
  for (const b of el.fmt.children) {
    const c = b.dataset.cmd;
    b.setAttribute('aria-pressed', c === 'heading' ? ed.editor.isActive('heading') : ed.editor.isActive(c));
  }
}
function placeFmt() {
  const e = ed?.editor;
  const show = e && state.mode === 'write' && (e.isFocused || el.fmt.contains(document.activeElement)) && !e.state.selection.empty;
  el.fmt.hidden = !show;
  if (!show) return;
  markFmt();
  const { from, to } = e.state.selection, a = e.view.coordsAtPos(from), b = e.view.coordsAtPos(to);
  const w = el.fmt.offsetWidth, x = Math.min(Math.max(8, (a.left + b.right) / 2 - w / 2), innerWidth - w - 8);
  const floor = document.querySelector('.bar').getBoundingClientRect().bottom + 8;   // never over the header
  let y = Math.min(a.top, b.top) - el.fmt.offsetHeight - 10;
  if (phone.matches || y < floor) y = Math.max(a.bottom, b.bottom) + 10;         // below when there's no room above
  el.fmt.style.left = x + 'px'; el.fmt.style.top = y + 'px';
}
el.fmt.addEventListener('mousedown', (e) => e.preventDefault());   // keep the selection
el.fmt.addEventListener('click', (e) => {
  const b = e.target.closest('[data-cmd]'); if (!b || !ed) return;
  const c = ed.editor.chain().focus(), cmd = b.dataset.cmd;
  ({ bold: () => c.toggleBold(), italic: () => c.toggleItalic(), heading: () => c.toggleHeading({ level: 2 }), bulletList: () => c.toggleBulletList(), blockquote: () => c.toggleBlockquote() })[cmd]().run();
  markFmt();
});
// On a phone the draft scrolls inside .stage, not the window; follow either, once a frame.
{ let q = false; const f = () => { q = false; if (!el.fmt.hidden) placeFmt(); };
  for (const s of [window, el.stage]) s.addEventListener('scroll', () => { if (!q) { q = true; requestAnimationFrame(f); } }, { passive: true }); }

let typeT;
function showPeek() {
  const tail = (state.transcript + (el.interim.textContent ? ' ' + el.interim.textContent : '')).trim();
  const m = msg.mic || msg.picker;
  el.peek.innerHTML = `<span>${esc(tail ? tail.slice(-260) : listening ? 'Go ahead…' : m ? (msg.mic ? m.replace(/\.?$/, '') + ', or tap here to type.' : m) : 'Press the mic and talk, or tap here to type.')}</span>`;   // a span, so the live cursor can follow the last word
  el.peek.classList.toggle('is-empty', !tail);
}
el.transcript.addEventListener('input', () => {
  if (msg.mic && !listening) status('mic', '');   // typing instead: a mic problem no longer needs saying
  state.transcript = el.transcript.value; grow(el.transcript); showPeek(); refreshBlank(); weigh(); paintSaid();
  cancelAdvance();
  clearTimeout(typeT); typeT = setTimeout(() => pull(model === 'off' ? false : /[.!?\n]\s*$/.test(state.transcript), 1200), 450); save();
});
el.transcript.addEventListener('blur', () => { typing = false; refreshBlank(); pull(true); });
el.transcript.addEventListener('paste', () => setTimeout(() => pull(true), 0));

// What you say runs on as sentences within a paragraph; a new paragraph starts only where you really
// paused (3s or more of quiet), or when you start talking again. Speech-to-text hands over text in
// arbitrary chunks, so a chunk never becomes a line of its own.
const PARA_PAUSE = 3000;
let paraNext = true;                                  // the next words start a paragraph
function say(text, para = false) {
  let t = text.trim(); if (!t) return;
  const prev = state.transcript.trimEnd();
  const fresh = !prev || para || paraNext; paraNext = false;
  if (fresh || /[.!?…]["”’)]?$/.test(prev)) t = t[0].toUpperCase() + t.slice(1);
  state.transcript = prev ? prev + (fresh ? '\n' : ' ') + t : t;
  el.transcript.value = state.transcript; grow(el.transcript); showPeek(); refreshBlank(); weigh(); paintSaid();
  pull(true);
}

// The sample "talks" one line at a time so you can watch phrases land.
// Typing from the first page (only when this browser can't listen): open the working view, then focus the field.
const startTyping = () => {
  typing = true;
  const vt = refreshBlank(true);
  const ready = () => { if (phone.matches) openSheet(true); el.transcript.focus({ preventScroll: true }); };
  // the field is on the page once the new view is in place; focus it then (or at once, with no transition)
  if (vt) vt.updateCallbackDone.then(ready, ready); else ready();
};
// After the sample is "said", its piece is written a block at a time, so you can watch each idea get
// covered. It stops the moment you type in the draft yourself, and never touches a draft you've started.
async function writeSample() {
  if (!stillSample() || state.mode !== 'write' || (state.draft || '').trim()) return;
  await ensureEditor();
  let html = '', last = ed.editor.getHTML();
  const step = still.matches ? 250 : 650;
  SAMPLE_DRAFT.forEach((block, i) => sampleTimers.push(setTimeout(() => {
    if (!stillSample() || state.mode !== 'write' || ed.editor.getHTML() !== last) return stopSample();
    html += block; ed.editor.commands.setContent(html, { emitUpdate: true }); last = ed.editor.getHTML();
    state.sampleDraft = state.draft;                 // so /new can still tell this note holds only the sample
  }, i * step)));
  // on a phone, once the piece is written and every line has drawn, the page comes back to full size
  // On a phone, once it's written, the sample shows a tap: the first idea's line to its words, held a moment,
  // then the page returns to that spot. One line, one move, nothing flickering across the story while it writes.
  if (phone.matches) {
    const end = SAMPLE_DRAFT.length * step;
    sampleTimers.push(setTimeout(() => { const first = el.draft.querySelector('mark[data-id]'); if (stillSample() && canvas.split && first) focusIdea(first.dataset.id); }, end + 900));
    sampleTimers.push(setTimeout(() => { if (stillSample()) canvas.close(); }, end + 2900));
  }
  sampleTimers.push(setTimeout(() => { if (stillSample()) nextUp(true); }, SAMPLE_DRAFT.length * step + (phone.matches ? 3700 : 1400)));
}
// The sample plays on timers; switching notes (or starting it again) cancels the rest.
let sampleTimers = [];
const stopSample = () => { sampleTimers.forEach(clearTimeout); sampleTimers = []; nextUp(false); };
// When the sample has played: try it for real. Talking clears the sample away and starts the mic on a
// clean page; your key opens Settings at the key.
function nextUp(on) { const n = $('nextUp'); if (n) n.hidden = !on; }
el.sample.addEventListener('click', () => {
  stopSample(); sampling = true;
  const lines = SAMPLE.split('\n');
  lines.forEach((line, i) => sampleTimers.push(setTimeout(() => {
    say(line, true);
    let added = 0;
    for (const t of SAMPLE_THEMES) for (const idea of t.ideas) if (idea.line === i && addPhrase(idea.label, false, idea.cues, themeFor(t.name))) added++;
    if (added) { renderPhrases(true); sync(); save(); }
  }, i * 650)));
  sampleTimers.push(setTimeout(afterTalk, lines.length * 650));
});

/* ---------- talk, then write ----------
   When you finish talking (stop the mic, or the sample ends), the last ideas are picked, their words
   sweep in, and the page moves you on to Write. Typing in what you said, or talking again, cancels it. */
/* Three beats, each one seen: gathering (the flame works, for at least a moment even when the ideas are
   found at once), gathered (the last ideas land one after another and the pill says how many, and what's
   next), then Write. */
let wantAdvance = false, advT, turn = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function cancelAdvance() { wantAdvance = false; clearTimeout(advT); turn++; thinking(false, 'beat'); handOff(''); }
async function afterTalk() {
  wantAdvance = true; clearTimeout(pullT);
  const mine = ++turn, mineStill = () => mine === turn && wantAdvance;
  if (!stillSample() && state.transcript.trim()) {   // the sample's ideas landed as it spoke
    thinking(true, 'beat');
    const beat = sleep(still.matches ? 600 : 1400);
    if (model !== 'off') await pullModel();
    while (inFlight) await sleep(250);
    await beat;
    if (!mineStill()) return;                        // talking again, typing or another note already cleared it
    if (model === 'off') pullLocal(true);            // found at once, shown when the gathering has been seen
  }
  if (!mineStill()) return;
  thinking(false, 'beat');
  if (state.mode !== 'spill' || !state.phrases.length) return;
  const n = state.phrases.length;
  handOff(`${n} ${n === 1 ? 'idea' : 'ideas'}. Now write it your way.`);
  // On a phone the sample shows the outline beside the page by opening it itself: the swipe, performed.
  if (stillSample() && phone.matches) canvas.open();
  advT = setTimeout(() => {
    handOff('');
    if (!wantAdvance || listening || state.mode !== 'spill') return;
    wantAdvance = false; go('write', true);
    if (stillSample()) setTimeout(writeSample, 1100);   // the sample goes on to write its piece
    else if (!phone.matches) setTimeout(() => ed?.editor.commands.focus('end'), 900);   // once everything has landed
  }, still.matches ? 900 : 2200);
}

/* ---------- voice ---------- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null, wake = null;
async function keepAwake(on) {                      // the screen stays on while you talk
  try { if (on) wake = await navigator.wakeLock?.request('screen'); else { await wake?.release(); wake = null; } } catch {}
}
function setListening(on) {
  listening = on; refreshBlank(); document.body.classList.toggle('listening', on); hearing.on(on);
  el.mic.setAttribute('aria-pressed', on);
  el.mic.setAttribute('aria-label', on ? 'Stop talking' : 'Start talking');
  if (!on) { el.interim.textContent = ''; }
  showPeek(); grow(el.transcript);
  // the mic shows how long you've been talking
  clearInterval(setListening.t);
  if (on) { const t0 = Date.now(), tick = () => { const s = Math.floor((Date.now() - t0) / 1000); $('micTime').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }; tick(); setListening.t = setInterval(tick, 1000); }
  keepAwake(on); buzz(on ? 12 : 6);
}
/* Who transcribes. "browser": the browser's own recognition (Chrome, Safari). "server": this app records
   short pieces of speech and sends them to the speech-to-text service it's configured with (see
   lib/speech.js), which may be running on your own machine. The page asks once at load. */
let voice = SR ? 'browser' : 'none', wavOnly = false, liveWords = false;
const canRecord = !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
function showVoice() {
  const ok = voice !== 'none';
  el.mic.disabled = !ok;
  showStart();
  if (ok && msg.mic === 'Voice needs Chrome or Safari.') status('mic', '');
  if (!ok) status('mic', 'Voice needs Chrome or Safari.');
}
showVoice();
fetch('/api/transcribe').then((r) => (r.ok ? r.json() : null)).then((c) => {
  if (c?.mode === 'server' && canRecord) { voice = 'server'; wavOnly = c.format === 'wav'; liveWords = !!c.live; showVoice(); }
}).catch(() => {});

// The first page's one button starts the mic straight away and the working view opens around it;
// you can type there too. Where this browser can't listen, it starts typing instead.
// A first visit, with no key and nothing of your own yet, leads with the sample: it shows the whole idea in
// twenty seconds, where talking without a key only gets the basic picker. After that, talking leads.
function talkNow() { return voice !== 'none' ? el.mic.click() : startTyping(); }
// ?first shows the first-visit page whatever this browser holds, for checking it
function isFresh() { if (new URLSearchParams(location.search).has('first')) return true; let key = ''; try { key = localStorage.getItem('spill.key') || ''; } catch {} return !key && !book.notes.some((n) => n.made || (n.transcript.trim() && !SAMPLE.startsWith(n.transcript.trim()))); }
function showStart() {
  const fresh = isFresh();
  document.body.classList.toggle('fresh', fresh);
  $('startTalk').querySelector('span').textContent = fresh ? 'See how it works' : voice !== 'none' ? 'Start talking' : 'Start typing';
  $('talkLink').textContent = voice !== 'none' ? 'start talking' : 'start typing';
}
$('startTalk').addEventListener('click', () => (document.body.classList.contains('fresh') ? el.sample.click() : talkNow()));
$('talkLink').addEventListener('click', talkNow);
let listeningWith = null;   // the engine that's actually running, whatever the mode says now
el.mic.addEventListener('click', async () => {
  if (!listening) paraNext = true;                  // talking again starts a new paragraph
  if (listening) {
    const note = state, engine = listeningWith; listeningWith = null;
    setListening(false); status('mic', '');
    thinking(true, 'beat');                         // gathering starts the moment you stop, while the last words arrive
    if (engine === 'server') await recorder?.finish(); else rec?.stop();
    if (state === note && !listening) afterTalk();  // switched notes, or talking again, while stopping: leave it alone
    else if (!listening) thinking(false, 'beat');
    return;
  }
  cancelAdvance();
  listeningWith = voice;
  if (voice === 'server') startRecording(); else startBrowserVoice();
});

function startBrowserVoice() {
  const note = state;
  rec = new SR();
  rec.continuous = true; rec.interimResults = true; rec.lang = navigator.language || 'en-US';
  let heardAt = 0;
  rec.onresult = (e) => {
    if (state !== note) return;                     // a late result for a note you've left
    hearing.level(.55 + Math.random() * .45);       // caught a word: the flame flares, never quite the same
    const now = performance.now();
    if (heardAt && now - heardAt > PARA_PAUSE) paraNext = true;   // a real pause before these words
    heardAt = now; spokeLast = now;
    let live = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      if (e.results[i].isFinal) say(e.results[i][0].transcript); else live += e.results[i][0].transcript;
    }
    el.interim.textContent = live; showPeek();
  };
  rec.onerror = (e) => {
    if (e.error === 'no-speech' || e.error === 'aborted') return;
    setListening(false);
    status('mic', e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'Mic blocked. Allow it for this page.'
      : e.error === 'network' ? 'Voice can’t connect here. Type instead.'
      : e.error === 'audio-capture' ? 'No microphone found.' : 'Voice stopped. Tap the mic to retry.');
  };
  rec.onend = () => { if (listening) { try { rec.start(); } catch {} } };  // browsers end sessions on pauses; keep going
  try { rec.start(); setListening(true); status('mic', ''); } catch { status('mic', 'Voice couldn’t start. Type instead.'); }
}

/* Recording for a speech-to-text service. Speech is cut into pieces at natural pauses (or every 20s), so
   each piece is a whole phrase and text arrives as you go. Pieces are sent as they're cut and written
   in the order they were spoken, whatever order the answers come back in. Silence is never sent. */
let recorder = null, recStarting = false;
// For a service that only reads WAV (whisper.cpp): one recorded piece as 16 kHz mono 16-bit WAV.
async function toWav(blob) {
  const audio = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(await blob.arrayBuffer());   // resampled as it's decoded
  const n = audio.length, chans = audio.numberOfChannels, out = new DataView(new ArrayBuffer(44 + n * 2));
  const text = (at, s) => { for (let i = 0; i < s.length; i++) out.setUint8(at + i, s.charCodeAt(i)); };
  text(0, 'RIFF'); out.setUint32(4, 36 + n * 2, true); text(8, 'WAVEfmt '); out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true);
  out.setUint32(24, 16000, true); out.setUint32(28, 32000, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true); text(36, 'data'); out.setUint32(40, n * 2, true);
  const data = Array.from({ length: chans }, (_, c) => audio.getChannelData(c));
  for (let i = 0; i < n; i++) { let v = 0; for (const d of data) v += d[i]; v = Math.max(-1, Math.min(1, v / chans)); out.setInt16(44 + i * 2, v < 0 ? v * 0x8000 : v * 0x7fff, true); }
  return new Blob([out], { type: 'audio/wav' });
}
async function startRecording() {
  if (recorder || recStarting) return;              // one recorder at a time
  recStarting = true;
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
  catch (e) { recStarting = false; listeningWith = null; status('mic', e?.name === 'NotAllowedError' ? 'Mic blocked. Allow it for this page.' : 'No microphone found.'); return; }
  recStarting = false;
  const note = state;                               // what's said now belongs to this note
  const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'].find((t) => MediaRecorder.isTypeSupported(t)) || '';
  const ctx = new AudioContext(), meter = ctx.createAnalyser();
  meter.fftSize = 1024; ctx.createMediaStreamSource(stream).connect(meter);
  const wave = new Float32Array(meter.fftSize);
  let piece = null, floor = 0.01, quietSince = 0, seq = 0, next = 0, failed = false, spokeAt = 0;
  const results = new Map(), pending = new Set(), paras = new Map();   // piece -> starts a paragraph
  // Words so far for pieces not yet written (liveWords): shown faintly where they'll land, and replaced by
  // the finished piece. Without them, a quiet … says words are on their way.
  const drafts = new Map(), settled = new Set(); let drafting = false, draftAt = 0;
  const showLive = () => {
    const words = [...drafts.keys()].sort((a, b) => a - b).map((k) => drafts.get(k)).join(' ');
    el.interim.textContent = state === note ? words || (pending.size ? '…' : '') : ''; showPeek();
  };
  const write = () => { while (results.has(next)) { const t = results.get(next); results.delete(next); drafts.delete(next); next++; if (t?.text && state === note) say(t.text, t.para); } showLive(); };
  const draft = async (p) => {
    drafting = true;
    try {
      const blob = new Blob(p.chunks, { type: p.r.mimeType || type }), body = wavOnly ? await toWav(blob) : blob;
      const r = await fetch('/api/transcribe', { method: 'POST', headers: { 'content-type': body.type || 'audio/webm', 'x-access-code': pref('spill.access', '') }, body });
      const text = r.ok ? (await r.json()).text || '' : '';
      if (text && !settled.has(p.n)) { drafts.set(p.n, text); showLive(); }   // the finished piece may have beaten it back
    } catch {} finally { drafting = false; draftAt = performance.now(); }
  };
  const send = (blob, n) => {
    const job = (wavOnly ? toWav(blob).catch(() => blob) : Promise.resolve(blob))
      .then((blob) => fetch('/api/transcribe', { method: 'POST', headers: { 'content-type': blob.type || 'audio/webm', 'x-access-code': pref('spill.access', '') }, body: blob }))
      .then(async (r) => {
        if (r.ok) return (await r.json()).text || '';
        if (!failed) {
          failed = true;
          status('mic', r.status === 401 ? 'Speech locked. Add your access code in Settings.'
            : r.status === 429 ? 'Speech is busy. Some words may be missing.'
            : 'Speech-to-text isn’t answering. Check the server, or type instead.');
        }
        return '';
      })
      .catch(() => '')
      .then((text) => { settled.add(n); results.set(n, { text, para: paras.get(n) }); pending.delete(job); write(); });
    pending.add(job); write();
  };
  const begin = () => {
    const chunks = [], r = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    piece = { r, chunks, start: performance.now(), heard: false, n: seq++ };
    r.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    r.start(liveWords ? 400 : undefined);           // in small parts, so what's said so far can be read
  };
  const cut = (more) => new Promise((done) => {
    const p = piece; if (!p) return done();
    p.r.onstop = () => { paras.set(p.n, !!p.para); if (p.heard) send(new Blob(p.chunks, { type: p.r.mimeType || type }), p.n); else results.set(p.n, null); write(); done(); };
    if (p.r.state === 'inactive') p.r.onstop(); else p.r.stop();   // a recorder that already stopped itself still finishes
    piece = null;
    if (more) begin();
  });
  // listen for pauses: a piece ends after 0.7s of quiet once someone has spoken for at least 1.5s
  const tick = setInterval(() => {
    if (!piece) return;
    meter.getFloatTimeDomainData(wave);
    let sum = 0; for (const v of wave) sum += v * v;
    const level = Math.sqrt(sum / wave.length), now = performance.now();
    const speaking = level > Math.max(0.012, floor * 3);
    if (!speaking) floor = floor * 0.95 + level * 0.05;   // learn the room's quiet
    hearing.level((20 * Math.log10(level / Math.max(floor, 0.002)) - 6) / 22);   // 6dB over the room is dark, 28dB fully lit
    if (speaking) { if (!piece.heard) piece.para = spokeAt > 0 && now - spokeAt > PARA_PAUSE; piece.heard = true; spokeLast = now; quietSince = 0; spokeAt = now; }
    else if (piece.heard) quietSince ||= now;
    const long = now - piece.start;
    if (liveWords && piece.heard && !drafting && long > 1200 && now - draftAt > 900 && piece.chunks.length) draft(piece);
    if ((piece.heard && quietSince && now - quietSince > 700 && long > 1500) || long > 20000) { quietSince = 0; cut(true); }
  }, 100);
  begin(); setListening(true); status('mic', '');
  recorder = {
    async finish() {
      const me = recorder;
      clearInterval(tick);
      try { await cut(false); } finally {
        stream.getTracks().forEach((t) => t.stop()); ctx.close().catch(() => {});   // the mic is released at once
      }
      if (recorder === me) recorder = null;         // free to start again while the last pieces finish
      await Promise.all([...pending]);
      if (!recorder) el.interim.textContent = '';
    },
  };
}

/* ---------- gestures: shared helpers ----------
   Release goes where the finger was heading (speed over the last 100ms, projected), and the settle
   carries that speed: on --ease (which starts at slope 1/.22 ≈ 4.5) a distance d at speed v takes
   4.5·d/v, never longer than the same move on a tap and never shorter than --t-fast. A finger that
   stops before lifting has no speed. */
const T_FAST = 120, T = 240;                          // match --t-fast and --t
const speed = (samples, up) => {
  const recent = samples.filter((p) => up.t - p.t <= 100);
  recent.push(up);
  const a = recent[0], b = recent[recent.length - 1];
  return b.t - a.t > 0 ? (b.y - a.y) / (b.t - a.t) : 0;   // px/ms
};
// Never slower than the tap's own timing (the cap); a fast flick only makes it quicker. No speed: leave it to the CSS.
const paced = (d, v, lo, hi) => (Math.abs(v) > 0.05 ? Math.min(hi, Math.max(lo, 4.5 * Math.abs(d) / Math.abs(v))) : null);
// Run one settle at its own length (inline !important beats the stylesheet), then hand back to the CSS.
const settleFor = (node, ms) => {
  if (ms == null) return;
  node.style.setProperty('transition-duration', ms + 'ms', 'important');
  clearTimeout(node._settle); node._settle = setTimeout(() => node.style.removeProperty('transition-duration'), ms + 60);
};

/* ---------- overlays are steps in history ----------
   Opening the library, Settings or the phone's sheet adds a step, so Back (or the Android back swipe)
   closes it instead of leaving the app. Closing any other way takes the step back off. */
const ovStack = [];
if (history.state?.ov) history.replaceState(null, '');   // a reload starts with nothing open
let ovSkipPop = false, ovFromPop = false;
function ovOpen(name) {
  if (ovStack.includes(name)) return;
  ovStack.push(name); history.pushState({ ov: name }, '');
}
function ovClose(name) {
  const i = ovStack.indexOf(name); if (i < 0) return;
  ovStack.splice(i, 1);
  if (!ovFromPop && history.state?.ov === name) { ovSkipPop = true; history.back(); }
}
addEventListener('popstate', () => {
  if (ovSkipPop) { ovSkipPop = false; return; }
  const top = ovStack[ovStack.length - 1]; if (!top) return;
  ovFromPop = true;
  try {
    if (top === 'settings') settingsOpen(false);
    else if (top === 'library') showLibrary(false);
    else if (top === 'split') canvas.close();
  } finally { ovFromPop = false; const i = ovStack.lastIndexOf(top); if (i >= 0) ovStack.splice(i, 1); }
});

/* ---------- phone: one canvas ----------
   As on a desk, the outline sits beside the page (what you said in Talk, your draft in Write). The page
   fills the screen; swipe right anywhere on it and the outline slides in while the page shrinks to a
   miniature beside it, with lines from each idea to its words. A tap on the miniature, a swipe back, the
   back button or the keyboard closes it. The finger sets --r (0 page, 1 split) and the release goes where
   it was heading, at its speed. A swipe from the very edge is left to the browser's own back gesture. */
function openSheet() {}                             // the drawer is gone: what you said is the page itself
var canvas = (() => {   // var: drawLines may ask before this line has run
  const stage = el.stage;
  let r = 0, split = false, drag = null, settleT;
  const ow = () => el.rail.offsetWidth || innerWidth * 0.56;
  const grown = () => { const ss = parseFloat(getComputedStyle(stage).getPropertyValue('--ss')) || .62; stage.style.setProperty('--grown', Math.round(stage.clientHeight * (1 / ss - 1)) + 'px'); };
  const usable = () => phone.matches && !document.body.classList.contains('blank') && !document.body.classList.contains('in-library');
  const paint = (v) => { r = v; stage.style.setProperty('--r', v.toFixed(4)); };
  function to(open, ms) {
    clearTimeout(settleT);
    if (!open && focusId) { focusId = null; hot(null); }   // the words stay in focus as the page grows back (setLit)
    if (open && !focusId && litId) setLit(null);          // opening the outline again starts fresh
    if (open === split && !stage.classList.contains('moving') && !drag) return;
    grown();
    stage.classList.add('moving'); stage.classList.remove('split');
    if (ms != null) stage.style.setProperty('--settle', ms + 'ms'); else stage.style.removeProperty('--settle');
    requestAnimationFrame(() => {
      const from = r; paint(open ? 1 : 0);
      // Settle when the page has actually finished moving (lines measured mid-flight land in the wrong place),
      // with a timer behind it in case there was nothing to move.
      const page = state.mode === 'write' ? document.querySelector('.pane-write') : el.sheet;
      let done = false;
      const settle = () => {
        if (done) return; done = true; clearTimeout(settleT); page.removeEventListener('transitionend', onEnd);
        stage.classList.remove('moving'); stage.classList.toggle('split', open); stage.style.removeProperty('--settle');
        if (open !== split) { split = open; if (open) ovOpen('split'); else ovClose('split'); }
        queueLines(); setTimeout(queueLines, 250);
      };
      const onEnd = (e) => { if (e.target === page && e.propertyName === 'transform') settle(); };
      page.addEventListener('transitionend', onEnd);
      settleT = setTimeout(settle, Math.abs(from - (open ? 1 : 0)) < .001 ? 0 : (ms ?? (open ? T : T_OUT + 40)) + 400);
    });
  }
  stage.addEventListener('pointerdown', (e) => {
    if (!usable() || drag || e.button > 0) return;
    if (!split && e.clientX < 16) return;                       // the browser's back swipe
    drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, r0: r, on: false, samples: [] };
  });
  stage.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
    if (!drag.on) {
      if (Math.hypot(dx, dy) < 10) return;
      // horizontal and the right way (open from the page, close from the split), or it's a scroll
      if (Math.abs(dx) < Math.abs(dy) * 1.2 || (drag.r0 < .5 ? dx < 0 : dx > 0)) { drag = null; return; }
      drag.on = true; drag.x0 = e.clientX;
      try { stage.setPointerCapture(e.pointerId); } catch {}
      clearTimeout(settleT); grown(); stage.classList.add('moving', 'dragging'); stage.classList.remove('split');
      return;
    }
    let v = drag.r0 + (e.clientX - drag.x0) / ow();
    if (v > 1) v = 1 + (v - 1) * .2; if (v < 0) v = v * .2;   // past either end it resists
    paint(v);
    drag.samples.push({ t: e.timeStamp, y: e.clientX });
  });
  const end = (e, cancelled) => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag; drag = null;
    if (!d.on) return;
    stage.classList.remove('dragging');
    const v = speed(d.samples, { t: e.timeStamp, y: e.clientX });   // px/ms, rightward positive
    const open = cancelled ? d.r0 > .5 : r + v * 99 / ow() > .5;
    to(open, paced((open ? 1 - r : r) * ow(), v, T_FAST, open ? T : T_OUT));
  };
  stage.addEventListener('pointerup', (e) => end(e, false));
  stage.addEventListener('pointercancel', (e) => end(e, true));
  // after a swipe, the click that follows it isn't a tap
  stage.addEventListener('click', (e) => {
    if (!usable()) return;
    if (e.target.closest('.edge')) { to(true); return; }
    if (split && e.target.closest('.pane-spill, .pane-write')) { e.preventDefault(); to(false); }
  }, true);
  return {
    get split() { return split; },
    get moving() { return stage.classList.contains('moving'); },
    open: () => usable() && to(true), close: () => to(false),
  };
})();
for (const s of [el.rail, el.sheet, document.querySelector('.pane-write')]) s.addEventListener('scroll', () => queueLines(), { passive: true });
phone.addEventListener('change', () => canvas.close());
new MutationObserver(() => { if (document.body.classList.contains('kb') && canvas.split && !el.rail.contains(document.activeElement)) canvas.close(); })
  .observe(document.body, { attributes: true, attributeFilter: ['class'] });
// The edge: a dot per idea in outline order, filled once the idea is used.
function paintEdge(used) {
  const edge = $('edge'); if (!edge) return;
  const ids = ordered().flatMap((g) => g.ideas.map((p) => p.id));
  const have = new Map([...edge.children].map((i) => [i.dataset.id, i]));
  edge.replaceChildren(...ids.map((id) => {
    const p = state.phrases.find((x) => x.id === id); if (!p) return null;
    const i = have.get(id) || Object.assign(document.createElement('i'), { className: '' });
    i.dataset.id = id; i.style.setProperty('--c', hue(p));
    i.classList.toggle('used', used.has(id));
    if (have.has(id) || quietSync) i.classList.add('settled');
    return i;
  }).filter(Boolean));
}

// Track the on-screen keyboard: the visible area shrinking from its tallest seen size at this width.
const vv = window.visualViewport;
if (vv) {
  // iOS pans the visual viewport as you type; writing a root variable each time restyles the whole page,
  // so it's read once a frame and written only when the number actually changes.
  let tallest = vv.height, width = vv.width, lastKb = -1, lastUp = null, queued = false;
  const onVV = () => {
    queued = false;
    if (vv.width !== width) { width = vv.width; tallest = vv.height; }
    tallest = Math.max(tallest, vv.height);
    const up = phone.matches && tallest - vv.height > 120;
    const kb = up ? Math.round(Math.max(0, innerHeight - vv.height - vv.offsetTop)) : 0;
    if (kb !== lastKb) { lastKb = kb; document.documentElement.style.setProperty('--kb', kb + 'px'); }
    if (up !== lastUp) { lastUp = up; document.body.classList.toggle('kb', up); }
  };
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(onVV); } };
  vv.addEventListener('resize', queue); vv.addEventListener('scroll', queue);
}

/* ---------- modes ---------- */
function setMode(mode) {
  if (mode === 'write' && listening) el.mic.click();
  const switching = state.mode !== mode;
  state.mode = mode; document.body.dataset.mode = mode; openSheet(false);
  // Arriving in Write starts at the top: the idea list from its first theme, the draft from its first line.
  if (switching && mode === 'write') { el.rail.scrollTop = 0; el.stage.scrollTop = 0; scrollTo({ top: 0, behavior: 'instant' }); }
  document.querySelectorAll('[data-go]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.go === mode));
  renderPhrases(); refreshBlank();
  if (mode === 'write') { pull(true); ensureEditor(); } else { grow(el.transcript); el.fmt.hidden = true; }
  sync(); save();
}
// Switching modes, each phrase travels to its new place; lines draw once everything has landed.
function go(mode, auto = false) {
  if (!auto) cancelAdvance();                       // you chose the view yourself: the hand-off stands down
  if (mode === state.mode) { if (phone.matches && canvas?.split) canvas.close(); return; }   // Write again from the split: back to the page
  if (openBand) band(openBand.el, openBand.btn, false);   // switching views closes any open menu
  document.documentElement.classList.toggle('auto-advance', auto);
  if (!document.startViewTransition || document.hidden) return setMode(mode);
  travelling = true;
  document.documentElement.classList.add('switching', mode === 'write' ? 'to-write' : 'to-talk');   // the panes' hand-off belongs to a view switch only
  const done = () => { travelling = false; document.documentElement.classList.remove('auto-advance', 'switching', 'to-write', 'to-talk'); queueLines(); };
  // Every idea travels, so the list moves as one: ideas that were out of sight start from where they
  // really were (below the fold, or scrolled away) and fade in on the way, rather than popping in late.
  tagVisible(true);
  quiet(document.startViewTransition(() => { setMode(mode); tagVisible(); })).finished.then(done, done)
    .then(() => { for (const li of el.list.children) li.style.viewTransitionClass = ''; });
}
// Only ideas you can see travel between views. One scrolled out of the list (or behind a bar)
// would otherwise be lifted out of its clipping and fly in the open.
const seenBefore = new Set();   // ideas on show when a view switch began (the list re-renders, so by id)
function tagVisible(before = false) {
  const list = el.list.getBoundingClientRect(), rail = el.rail.getBoundingClientRect();
  // the idea column fades out over its last 40px on a desk; an idea in that fade isn't really on show
  const fade = phone.matches ? 0 : 40;
  if (before) seenBefore.clear();
  const top = Math.max(rail.top, document.querySelector('.bar').getBoundingClientRect().bottom);
  const bottom = Math.min(rail.bottom - fade, document.querySelector('.dock').getBoundingClientRect().top, innerHeight);
  for (const li of el.list.children) {
    const r = li.getBoundingClientRect();
    const seen = r.bottom > top && r.top < bottom && r.right > Math.max(0, list.left - 40) && r.left < innerWidth;
    if (!li.dataset.id) { li.style.viewTransitionName = 'none'; continue; }
    if (before) { if (seen) seenBefore.add(li.dataset.id); li.style.viewTransitionName = li.dataset.id; li.style.viewTransitionClass = seen ? '' : 'offstage'; continue; }
    const was = seenBefore.has(li.dataset.id);
    // In view before and after: it flies. Only after: it comes from where it was, fading in.
    // Only before: it goes to where it now is, fading out. Neither: it stays out of it.
    li.style.viewTransitionName = seen || was ? li.dataset.id : 'none';
    li.style.viewTransitionClass = seen && was ? '' : seen ? 'offstage' : was ? 'exiting' : '';
  }
}
document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => go(b.dataset.go)));

/* ---------- settings: appearance, accent, model ----------
   Preferences live in one Settings panel (a side panel on a desk, a sheet on a phone), grouped so
   deeper settings can join later. Light and dark each keep their own accent: cobalt and orange. */
const settingsBtn = $('settingsBtn'), settings = $('settings'), scrim = $('scrim'), swatchRow = $('swatchRow'), schemeRow = $('schemeRow');
const darkQuery = matchMedia('(prefers-color-scheme: dark)');
const pref = (k, d) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
const keep = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
const isDark = () => { const s = pref('spill.scheme', 'dark'); return s === 'dark' || (s === 'system' && darkQuery.matches); };
const accentFor = (mode) => pref('spill.accent.' + mode, mode === 'light' ? pref('spill.accent', DEFAULT_ACCENT.light) : DEFAULT_ACCENT.dark);
function applyLook() {
  const dark = isDark(), mode = dark ? 'dark' : 'light', id = accentFor(mode).toLowerCase(), root = document.documentElement;
  const sw = ACCENTS.find(([, light]) => light === id);
  if (dark) root.dataset.dark = ''; else delete root.dataset.dark;
  root.style.setProperty('--accent', sw ? sw[dark ? 2 : 1] : id);
  $('themeColor').content = dark ? '#0e1013' : '#fcfbf8';
  $('accentFor').textContent = dark ? 'for dark' : 'for light';
  for (const b of swatchRow.children) { b.style.setProperty('--s', b.dataset[mode]); b.setAttribute('aria-pressed', b.dataset.hex === id); }
  const scheme = pref('spill.scheme', 'dark'), opts = [...schemeRow.querySelectorAll('[data-scheme]')];
  opts.forEach((b) => b.setAttribute('aria-pressed', b.dataset.scheme === scheme));
  schemeRow.style.setProperty('--i', Math.max(0, opts.findIndex((b) => b.dataset.scheme === scheme)));
  queueLines();
}
swatchRow.innerHTML = ACCENTS.map(([name, light, dark]) => `<button class="swatch" data-hex="${light}" data-light="${light}" data-dark="${dark}" aria-label="${name}" title="${name}"></button>`).join('');
/* Menus are bands: they unfold flat from under the header, full width, and the page behind fades back.
   One open at a time; Escape, the scrim or the same button closes. */
let openBand = null, lastFocus = null;
function band(el, btn, on) {
  if (on && openBand && openBand.el !== el) band(openBand.el, openBand.btn, false);
  const shown = !el.hidden && !el.classList.contains('closing');
  if (on === shown) return;
  btn.setAttribute('aria-expanded', on);
  clearTimeout(el._t);
  if (on) {
    lastFocus = document.activeElement; openBand = { el, btn };
    el.hidden = false; scrim.hidden = false; scrim.style.pointerEvents = ''; el.classList.remove('closing');
    cancelAnimationFrame(el._raf);
    el._raf = requestAnimationFrame(() => { el._raf = requestAnimationFrame(() => { el.classList.add('open'); scrim.classList.add('open'); }); });
    if (el === settings) ovOpen('settings');
  } else {
    cancelAnimationFrame(el._raf);                 // closed before it finished opening: don't reopen it
    if (openBand?.el === el) openBand = null;
    el.classList.remove('open'); el.classList.add('closing'); scrim.classList.remove('open');
    scrim.style.pointerEvents = 'none';            // a closing scrim never swallows the next click
    // reduced motion keeps the fade, so the wait stays; only the movement is gone
    el._t = setTimeout(() => { el.hidden = true; el.classList.remove('closing'); el.style.removeProperty('transform'); if (!openBand) { scrim.hidden = true; scrim.style.pointerEvents = ''; } }, +(el.dataset.out || T_OUT));
    if (el === settings) ovClose('settings');
  }
}
const settingsOpen = (on) => { band(settings, settingsBtn, on); if (on) applyLook(); };
settingsBtn.addEventListener('click', () => settingsOpen(settings.hidden || settings.classList.contains('closing')));
scrim.addEventListener('click', () => { if (openBand) band(openBand.el, openBand.btn, false); });
$('setDone').addEventListener('click', () => settingsOpen(false));
// On a phone Settings is a sheet: pull it down by its top to put it away.
// It follows the finger 1:1 (and resists upward), goes on a flick or past 80px, and slides away from
// wherever the finger let go, at the finger's speed. One finger at a time; an interruption puts it back.
{
  const head = $('setHead'); let g = null;
  head.addEventListener('pointerdown', (e) => {
    if (!phone.matches || g || e.target.closest('button')) return;
    g = { id: e.pointerId, y0: e.clientY, dy: 0, samples: [{ t: e.timeStamp, y: e.clientY }] };
    head.setPointerCapture(e.pointerId); settings.classList.add('dragging');
  });
  head.addEventListener('pointermove', (e) => {
    if (!g || e.pointerId !== g.id) return;
    const d = e.clientY - g.y0;
    g.dy = d < 0 ? -Math.sqrt(-d) * 2 : d;
    settings.style.setProperty('transform', `translateY(${g.dy}px)`, 'important');   // tracks even under reduced motion
    scrim.style.setProperty('opacity', (0.55 * Math.max(0, 1 - g.dy / settings.offsetHeight)).toFixed(3), 'important');
    g.samples.push({ t: e.timeStamp, y: e.clientY });
    while (g.samples.length > 2 && e.timeStamp - g.samples[0].t > 100) g.samples.shift();
  });
  const end = (e, cancelled) => {
    if (!g || e.pointerId !== g.id) return;
    const d = g; g = null;
    const v = speed(d.samples, { t: e.timeStamp, y: e.clientY });
    const go = !cancelled && (d.dy + v * 99 > 80 || v > 0.5);
    settings.classList.remove('dragging'); scrim.style.removeProperty('opacity');
    settleFor(settings, go ? paced(settings.offsetHeight - d.dy, v, T_FAST, 280) : T);
    settings.style.removeProperty('transform');    // the slide starts from where the finger let go
    if (go) settingsOpen(false);
  };
  head.addEventListener('pointerup', (e) => end(e, false));
  head.addEventListener('pointercancel', (e) => end(e, true));
}
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (openBand) { const b = openBand.btn; band(openBand.el, b, false); b.focus(); }
  else if (phone.matches && el.sheet.classList.contains('open') && !document.body.classList.contains('in-library')) openSheet(false);
});
swatchRow.addEventListener('click', (e) => {
  const b = e.target.closest('.swatch'); if (!b) return;
  keep('spill.accent.' + (isDark() ? 'dark' : 'light'), b.dataset.hex); applyLook(); buzz();
});
// Writing font and text size: for what you write and what you said (the app's own labels stay put).
// Applied to the root before first paint by the head script; here they're switched and remembered.
const fontRow = $('fontRow'), sizeRow = $('sizeRow');
function applyType() {
  const root = document.documentElement, font = pref('spill.font', 'serif'), size = pref('spill.size', 'm');
  if (font === 'serif') delete root.dataset.font; else root.dataset.font = font;
  if (size === 'm') delete root.dataset.size; else root.dataset.size = size;
  for (const [row, key, val] of [[fontRow, 'font', font], [sizeRow, 'size', size]]) {
    const opts = [...row.querySelectorAll(`[data-${key}]`)];
    opts.forEach((b) => b.setAttribute('aria-pressed', b.dataset[key] === val));
    row.style.setProperty('--i', Math.max(0, opts.findIndex((b) => b.dataset[key] === val)));
  }
  grow(el.transcript); paintSaid(); queueLines();   // the text reflows: the transcript, its marks and the lines follow
}
fontRow.addEventListener('click', (e) => { const b = e.target.closest('[data-font]'); if (!b) return; keep('spill.font', b.dataset.font); buzz(); applyType(); });
sizeRow.addEventListener('click', (e) => { const b = e.target.closest('[data-size]'); if (!b) return; keep('spill.size', b.dataset.size); buzz(); applyType(); });
applyType();
schemeRow.addEventListener('click', (e) => {
  const b = e.target.closest('[data-scheme]'); if (!b) return;
  keep('spill.scheme', b.dataset.scheme); buzz();
  if (document.startViewTransition && !document.hidden) quiet(document.startViewTransition(applyLook)); else applyLook();   // a crossfade, so reduced motion keeps it
});
// After a key or code changes, ask the model again about this note.
const regather = () => { model = 'unknown'; asked = ''; status('picker', ''); if (state.transcript.trim()) pull(true, 0); };
// Access code: unlocks the hosted model for people who've been given one. Kept on this device only.
const accessForm = $('accessForm'), accessInput = $('accessInput'), accessState = $('accessState');
const showAccess = () => { accessState.textContent = pref('spill.access', '') ? 'Saved on this device' : 'For the hosted model, if you’ve been given one.'; };
accessForm.addEventListener('submit', (e) => {
  e.preventDefault();
  keep('spill.access', accessInput.value.trim()); accessInput.value = '';
  showAccess(); regather();
});
showAccess();
// Your own key: kept on this device only and sent straight to its provider, never to Kindling (byok.js).
// The saved key is never shown again; the field only takes a new one.
const keyForm = $('keyForm'), keyInput = $('keyInput'), keyState = $('keyState'), keyModel = $('keyModel'), keyDrop = $('keyDrop');
const showKey = () => {
  const p = providerOf(pref('spill.key', ''));
  keyState.textContent = p ? `${PROVIDERS[p].name} key saved on this device. Ideas come from your account.` : 'An Anthropic or OpenRouter key. It stays on this device and goes only to that provider.';
  keyDrop.hidden = !p; keyModel.hidden = !p;
  keyModel.placeholder = p ? `Model (${PROVIDERS[p].model})` : '';
  keyModel.value = pref('spill.keyModel', '');
};
keyForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const k = keyInput.value.trim();
  if (k && !providerOf(k)) { keyState.textContent = 'That doesn’t look like an Anthropic (sk-ant-…) or OpenRouter (sk-or-…) key.'; return; }
  if (k) { keep('spill.key', k); keyInput.value = ''; }
  keep('spill.keyModel', keyModel.value.trim());
  showKey(); regather();
});
keyDrop.addEventListener('click', () => { keep('spill.key', ''); keep('spill.keyModel', ''); showKey(); regather(); });
showKey();
darkQuery.addEventListener('change', () => { if (pref('spill.scheme', 'dark') === 'system') applyLook(); });
applyLook();

/* ---------- hide marks ---------- */
const marksBtn = $('marks');
function setClean(on) {
  document.body.classList.toggle('clean', on);
  marksBtn.setAttribute('aria-pressed', on); marksBtn.querySelector('.tool-text').textContent = on ? 'Show marks' : 'Hide marks'; marksBtn.setAttribute('aria-label', on ? 'Show marks' : 'Hide marks');
  keep('spill.clean', on ? '1' : ''); queueLines();
}
marksBtn.addEventListener('click', () => setClean(!document.body.classList.contains('clean')));
setClean(pref('spill.clean', '') === '1');


/* ---------- housekeeping ---------- */
el.copy.addEventListener('click', async () => {
  try {
    if (window.ClipboardItem && ed) await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([ed.html()], { type: 'text/html' }), 'text/plain': new Blob([ed.text()], { type: 'text/plain' }) })]);
    else await navigator.clipboard.writeText(state.draft);
    el.copy.querySelector('.tool-text').textContent = 'Copied';
    el.copy.classList.add('done'); buzz();               // the icon turns into a tick: on a phone it's the only sign
  } catch { el.copy.querySelector('.tool-text').textContent = 'Copy failed'; el.copy.classList.add('failed'); }
  setTimeout(() => { el.copy.querySelector('.tool-text').textContent = 'Copy draft'; el.copy.classList.remove('done', 'failed'); }, 1400);
});
/* ---------- your notes: a page, not a menu ----------
   The wordmark opens the list of notes as its own page. Choosing one takes you back in. */
const homeBtn = $('homeBtn'), library = $('library');
const titleOf = (n) => n.title || n.themes?.[0]?.name || (n.transcript || n.draft || '').trim().split(/\s+/).slice(0, 6).join(' ') || 'Empty note';
const when = (t) => { const d = new Date(t), now = new Date(); return d.toDateString() === now.toDateString() ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString([], { month: 'short', day: 'numeric' }); };
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
let armedId = null, armT;
function renderNotes() {
  const full = book.notes.length >= MAX_NOTES;
  if (document.activeElement !== $('noteTitle')) $('noteTitle').textContent = titleOf(state);
  const notes = [...book.notes].sort((a, b) => b.updated - a.updated);
  // Laid out like Write: the margin on the left holds what's here and New note (where a note's ideas sit),
  // and the page column holds the notes. Each note: title, when and how much, and the opening of what you
  // wrote (or said, if there's no draft yet). The note you're in carries the accent dot.
  const ideas = book.notes.reduce((n, x) => n + x.phrases.length, 0);
  const excerpt = (n) => {
    // a heading or a spoken line without punctuation still ends before the next one starts
    const t = ((n.draft || '').trim() || (n.transcript || '').trim()).split(/\n+/).map((l) => l.trim()).filter(Boolean)
      .map((l) => (/[.!?…:;]["”’)]?$/.test(l) ? l : l + '.')).join(' ').replace(/\s+/g, ' ');
    return t.length > 170 ? t.slice(0, 170).replace(/\s+\S*$/, '') + '…' : t;
  };
  // How far a note has come: the share of its ideas your draft covers (or you ticked off by hand).
  const covered = (n) => { const { matched } = matchDraft(n.draft || '', n.phrases); return n.phrases.filter((p) => matched.has(p.id) || p.ticked).length; };
  library.innerHTML = `
    <aside class="lib-head">
      <p class="lib-count">${plural(book.notes.length, 'note')}</p>
      <p class="lib-sum">${ideas ? `${plural(ideas, 'idea')} gathered. ` : ''}${full ? `Delete one to start another; ${MAX_NOTES} for now.` : 'Kept in this browser.'}</p>
      <button class="lib-new" ${full ? 'disabled' : ''}><span aria-hidden="true">+</span> New note</button>
    </aside>
    <ol class="lib-list">${notes.map((n) => `
      <li class="lib-item ${n.id === state.id ? 'current' : ''}">
        <button class="lib-open" data-open="${n.id}">
          <span class="lib-row">${progressFlame(n.phrases.length ? covered(n) / n.phrases.length : 0)}<span class="lib-title">${esc(titleOf(n))}</span></span>
          <span class="lib-meta">${n.id === state.id ? 'Open now' : when(n.updated)}${n.themes.length ? ` · ${plural(n.themes.length, 'theme')} · ${covered(n)} of ${plural(n.phrases.length, 'idea')} used` : ''}</span>
          ${excerpt(n) ? `<span class="lib-excerpt">${esc(excerpt(n))}</span>` : ''}
        </button>
        <button class="lib-del ${armedId === n.id ? 'armed' : ''}" data-del="${n.id}" aria-label="${armedId === n.id ? 'Confirm: delete this note' : 'Delete this note'}">${armedId === n.id ? 'Delete?' : 'Delete'}</button>
      </li>`).join('')}</ol>`;
}
/* A note's flame: the mark with its dots lit from the blue heart outward by the share of ideas used, the
   rest unlit. A new note is a cold flame; a finished one burns whole. Pointing at a note rekindles its
   flame: the lit dots catch one after another in that same order (style.css). */
const FLAME_DOTS = [...document.querySelectorAll('.wm-flame circle')]
  .map((c) => ({ x: c.getAttribute('cx'), y: c.getAttribute('cy'), d: Math.hypot(c.getAttribute('cx') - 24, c.getAttribute('cy') - 35) }))
  .sort((a, b) => a.d - b.d);
function progressFlame(share) {
  const lit = Math.round(share * FLAME_DOTS.length);
  return `<svg class="lib-flame" viewBox="0 0 48 48" aria-hidden="true">${FLAME_DOTS.map((c, i) =>
    `<circle cx="${c.x}" cy="${c.y}" r="1.76"${i < lit ? ` class="lit" style="--i:${i}"` : ''}/>`).join('')}</svg>`;
}
function showLibrary(on) {
  if (on === document.body.classList.contains('in-library')) return;
  if (on) { armedId = null; renderNotes(); if (listening) el.mic.click(); if (openBand) band(openBand.el, openBand.btn, false); }
  const apply = () => { document.body.classList.toggle('in-library', on); library.hidden = !on; queueLines(); };
  if (on) ovOpen('library'); else ovClose('library');
  let swap = null;
  if (document.startViewTransition && !document.hidden) quiet(swap = document.startViewTransition(apply)); else apply();   // a crossfade: reduced motion keeps it
  if (on) setTimeout(() => library.querySelector('.current .lib-open')?.focus({ preventScroll: true, focusVisible: false }), 50);   // ready for the keyboard, no ring after a click
  return swap?.updateCallbackDone;
}
function openNote(n) {
  if (scratch && book.notes.includes(n)) scratch = false;   // a real note opened from /home saves as usual
  if (listening) el.mic.click();
  stopSample(); state = n; book.current = n.id;
  rendered.clear(); painted.clear(); cancelAdvance(); sampling = false; usedBefore = new Set(); asked = gatheredOf(state); typing = false; msg.mic = ''; status('picker', '');
  state.phrases.forEach((p) => { rendered.add(p.id); painted.add(p.id); });
  state.themes.forEach((t) => rendered.add(t.id));
  el.transcript.value = state.transcript;
  if (ed) ed.editor.commands.setContent(state.draftHTML || (state.draft ? paras(state.draft) : ''), { emitUpdate: false });
  quietSync = true; setMode(state.mode); showPeek(); grow(el.transcript); renderNotes(); save();
  requestAnimationFrame(() => { quietSync = false; });
}
homeBtn.addEventListener('click', () => showLibrary(!document.body.classList.contains('in-library')));

// Titles are text you can type into: click anywhere in one and edit it. It saves as you type;
// Enter finishes, Escape undoes the edit, and an empty title goes back to the automatic one.
function editable(node, getNote) {
  let before = '';
  node.addEventListener('focus', () => { before = node.textContent; });
  node.addEventListener('input', () => {
    const n = getNote(); if (!n) return;
    const t = node.textContent.replace(/\s+/g, ' ').trim().slice(0, 80);
    if (t) n.title = t; else delete n.title;
    if (n === state && node !== $('noteTitle')) $('noteTitle').textContent = titleOf(n);
    save();
  });
  node.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); node.blur(); }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); node.textContent = before; node.dispatchEvent(new Event('input')); node.blur(); }
  });
  node.addEventListener('blur', () => { const n = getNote(); if (n) node.textContent = titleOf(n); if (node === $('noteTitle')) renderNotes(); });
}
editable($('noteTitle'), () => state);

addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.body.classList.contains('in-library') && !openBand) showLibrary(false); });
function newNote() {
  if (book.notes.length >= MAX_NOTES) { showLibrary(true); return; }   // the notes page says why
  const n = blankNote(); n.made = true; book.notes.push(n); openNote(n);   // made by hand: the welcome page leads with talking from here on
  // a new note starts: once the notes page is out of the way the mic comes on (or the typing box opens),
  // not the welcome page again
  Promise.resolve(showLibrary(false)).then(talkNow, talkNow);
}

/* ---------- keyboard ----------
   Single keys when you're not in the text, the same keys with Option (Alt) while you are, and Esc to step
   out of the text. On the notes page the arrows move between notes and Enter opens one. The list lives in
   Settings, and ? opens it there. */
const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
document.querySelectorAll('.mod-key').forEach((k) => { k.textContent = isMac ? '⌥ Option' : 'Alt'; });
const inLib = () => document.body.classList.contains('in-library');
const inField = (t) => !!t?.closest?.('input, textarea, select, [contenteditable="true"]');
function focusText() {
  if (inLib()) showLibrary(false);
  if (state.mode === 'write') ed?.editor.commands.focus('end');
  else { if (phone.matches) openSheet(true); el.transcript.focus(); el.transcript.setSelectionRange(el.transcript.value.length, el.transcript.value.length); }
}
const SHORTCUTS = {
  KeyN: () => newNote(),
  KeyL: () => showLibrary(!inLib()),
  KeyT: () => { if (inLib()) showLibrary(false); go('spill'); },
  KeyW: () => { if (inLib()) showLibrary(false); go('write'); },
  KeyM: () => {
    if (inLib()) showLibrary(false);
    if (document.body.classList.contains('blank')) $('startTalk').click(); else if (!el.mic.disabled) el.mic.click();
  },
  KeyH: () => { if (!inLib()) marksBtn.click(); },
  KeyC: () => { if (!inLib() && state.mode === 'write') el.copy.click(); },
  Slash: () => focusText(),
  Comma: () => settingsOpen(settings.hidden || settings.classList.contains('closing')),
};
// Esc steps out of the text. Caught on the way down, since the editor keeps Esc to itself.
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || e.isComposing || openBand) return;
  const t = e.target;
  if (t === el.transcript || t.closest?.('.ProseMirror')) setTimeout(() => t.blur(), 0);   // after the editor has had its say
}, true);
addEventListener('keydown', (e) => {
  if (e.defaultPrevented || e.isComposing || e.metaKey || e.ctrlKey) return;
  const field = inField(e.target);
  if (e.key === '?' && !field) { e.preventDefault(); settingsOpen(true); setTimeout(() => $('keysRow').scrollIntoView({ block: 'nearest' }), 60); return; }
  if (inLib() && !field && (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'j' || e.key === 'k')) {
    const items = [...library.querySelectorAll('.lib-open')], i = items.indexOf(document.activeElement);
    const next = items[Math.max(0, Math.min(items.length - 1, (i < 0 ? -1 : i) + (e.key === 'ArrowDown' || e.key === 'j' ? 1 : -1)))];
    if (next) { e.preventDefault(); next.focus(); }
    return;
  }
  // letters by their key (so Option+letter still finds them), punctuation by what it types (layouts move it)
  const run = SHORTCUTS[/^Key[A-Z]$/.test(e.code) ? e.code : { '/': 'Slash', ',': 'Comma' }[e.key]];
  if (!run || e.repeat) return;
  if (e.altKey ? false : (field || e.shiftKey)) return;               // a bare letter in the text is just a letter
  if (openBand && run !== SHORTCUTS.Comma) return;                          // Settings is open: its own controls first
  e.preventDefault(); run();
});

// Arming a delete only changes its own word, so the list (and a flame you're pointing at) stays still.
function showArmed() {
  for (const b of library.querySelectorAll('.lib-del')) {
    const on = b.dataset.del === armedId;
    b.classList.toggle('armed', on); b.textContent = on ? 'Delete?' : 'Delete';
    b.setAttribute('aria-label', on ? 'Confirm: delete this note' : 'Delete this note');
  }
}
library.addEventListener('click', (e) => {
  if (e.target.closest('.lib-new')) { newNote(); return; }
  const del = e.target.closest('[data-del]');
  const open = e.target.closest('[data-open]') || (!del && e.target.closest('.lib-item')?.querySelector('[data-open]'));
  if (open) { const n = book.notes.find((x) => x.id === open.dataset.open); if (n && n !== state) openNote(n); showLibrary(false); return; }
  if (del) {
    const id = del.dataset.del;
    if (armedId !== id) { armedId = id; clearTimeout(armT); armT = setTimeout(() => { armedId = null; showArmed(); }, 3000); showArmed(); return; }
    armedId = null; clearTimeout(armT);
    book.notes = book.notes.filter((x) => x.id !== id);
    if (!book.notes.length) book.notes.push(blankNote());
    if (state.id === id) openNote(book.notes[0]);
    renderNotes(); save();
  }
});
renderNotes();

if (scratch) openNote(blankNote());
// ?new opens the first page: an empty note if there is one, else a note that only holds the sample
// (cleared), else a new one. Handy for coming back to the start.
if (new URLSearchParams(location.search).has('new') || location.pathname === '/new') {
  let n = book.notes.find((x) => !x.transcript.trim() && !x.phrases.length && !(x.draft || '').trim());
  // a note that only holds the sample is disposable: clear it rather than make another
  const sampleOnly = book.notes.find((x) => x.transcript.trim() && SAMPLE.startsWith(x.transcript.trim()) && (!(x.draft || '').trim() || x.draft === x.sampleDraft));
  if (!n && sampleOnly) n = Object.assign(sampleOnly, { ...blankNote(), id: sampleOnly.id, created: sampleOnly.created });
  if (!n) { n = blankNote(); book.notes.push(n); }   // asked for by address, so it may go past the usual limit
  n.mode = 'spill'; openNote(n);
  history.replaceState(null, '', new URLSearchParams(location.search).has('first') ? '/?first' : '/');
}

el.transcript.value = state.transcript;
state.phrases.forEach((p) => { rendered.add(p.id); painted.add(p.id); });   // nothing sweeps in on reload
state.themes.forEach((t) => rendered.add(t.id));
setMode(state.mode); showPeek();
requestAnimationFrame(() => { quietSync = false; });

// A hairline under the header appears once the page has scrolled beneath it.
// In Write on a desk, the header also slides away while you read down and comes back on the way up.
// It waits for a deliberate scroll, not a nudge: a steady 64px down to leave, 32px back up (or
// reaching the top, or the pointer moving up to it) to return.
let lastY = 0, travel = 0, scrollQueued = false;
let backT;
const barAway = (on) => {
  const b = document.body.classList; if (on === b.contains('bar-away')) return;
  b.toggle('bar-away', on); b.toggle('bar-back', !on);
  clearTimeout(backT); if (!on) backT = setTimeout(() => b.remove('bar-back'), 700);
};
const onScroll = () => {
  scrollQueued = false;
  const y = el.stage.scrollTop || scrollY, dy = y - lastY; lastY = y;
  document.body.classList.toggle('scrolled', y > 4);
  if (y < 96) { travel = 0; return barAway(false); }
  travel = Math.sign(dy) === Math.sign(travel) ? travel + dy : dy;
  if (travel > 64) barAway(true); else if (travel < -32) barAway(false);
};
for (const scroller of [el.stage, window]) scroller.addEventListener('scroll', () => {
  if (!scrollQueued) { scrollQueued = true; requestAnimationFrame(onScroll); }
}, { passive: true });
addEventListener('pointermove', (e) => { if (e.clientY < 72 && document.body.classList.contains('bar-away')) { travel = 0; barAway(false); } }, { passive: true });

// Room to scroll the last line up to the middle of the window, but only once the draft is long
// enough to reach the bottom; a short or empty draft doesn't scroll at all.
{
  const draft = document.getElementById('draft');
  const fit = () => {
    const last = draft.firstElementChild?.lastElementChild; if (!last) return;
    const reach = last.getBoundingClientRect().bottom + scrollY;   // the writing itself, not the editor's minimum height
    document.body.classList.toggle('draft-long', reach > innerHeight - 140);
  };
  const ro = new ResizeObserver(fit);
  ro.observe(draft);
  new MutationObserver(() => { if (draft.firstElementChild) ro.observe(draft.firstElementChild); fit(); }).observe(draft, { childList: true });
  if (draft.firstElementChild) ro.observe(draft.firstElementChild);
  addEventListener('resize', fit, { passive: true });
}

/* ---------- works offline ----------
   A service worker keeps a copy of the page, so the installed app opens with no connection (sw.js). */
if ('serviceWorker' in navigator && location.protocol !== 'file:') addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));

/* ---------- run it yourself ----------
   The first page's one quiet footer: a pill for coding agents. Copy prompt puts a short setup prompt on
   the clipboard for Claude Code, Codex or Cursor, which clones the code and follows AGENTS.md; the GitHub
   mark goes to the code. */
// On a Mac, a second pill downloads the Mac app (Apple silicon). Inside that app, the row is hidden.
if (IN_APP) document.body.classList.add('in-app');
else if (/Mac/.test(navigator.platform) && !navigator.maxTouchPoints) {   // an iPad says Mac too, but has touch
  $('macPill').hidden = false;
  // the app is built for Apple silicon: where the browser can say it's an Intel Mac, don't offer it
  navigator.userAgentData?.getHighEntropyValues?.(['architecture']).then((d) => { if (d.architecture === 'x86') $('macPill').hidden = true; }).catch(() => {});
}
const openKey = () => { settingsOpen(true); setTimeout(() => { $('keyForm').scrollIntoView({ block: 'center' }); $('keyInput').focus({ preventScroll: true }); }, 320); };
{
  const AGENT = 'Set up Kindling Thoughts to run locally on this machine. Clone https://github.com/royaltaay/kindling-thoughts and follow its AGENTS.md: it needs Node 22 or newer, installs its two dependencies, and asks me which model to use (my Anthropic key, a free local model with Ollama, or none for now). When it\u2019s running, open it in my browser.';
  const pill = $('agentPill'), done = pill.querySelector('.at-done');   // the two labels share one cell: no shift
  let t = 0;
  $('agentCopy').addEventListener('click', async () => {
    let ok = false;
    try { await navigator.clipboard.writeText(AGENT); ok = true; } catch {}
    if (!ok) {   // no clipboard here: select the prompt so it can be copied by hand
      const box = document.createElement('textarea'); box.value = AGENT; box.className = 'agent-fallback'; box.readOnly = true;
      pill.parentElement.after(box); box.select();   // after the row: inside it, the row's own shift would hold the box try { ok = document.execCommand('copy'); } catch {} if (ok) box.remove();
    }
    done.textContent = ok ? 'Copied' : 'Copy it above'; pill.classList.add('copied');
    clearTimeout(t); t = setTimeout(() => pill.classList.remove('copied'), 2600);
  });
}

/* ---------- without a model ----------
   When a gather finds no model to ask (no key, and the server has none or is locked), a pill says ideas
   stay basic and offers your own key. Only then: a server with its own model never shows it. Once per visit. */
let nudged = false;
function nudgeKey() {
  if (nudged || IN_APP || pref('spill.key', '')) return;   // the app has its own, standing pill (below)
  nudged = true; $('keyNudge').hidden = false;
}
{
  const show = (on) => { $('keyNudge').hidden = !on; };
  if (!IN_APP) {
    $('nudgeKey').addEventListener('click', () => { show(false); openKey(); });
    $('keyForm').addEventListener('submit', () => show(false));
  }
  $('nudgeClose').addEventListener('click', () => show(false));
}

$('nextClose').addEventListener('click', () => nextUp(false));
$('nextKey').addEventListener('click', () => { nextUp(false); openKey(); });
$('nextTalk').addEventListener('click', () => {
  nextUp(false); stopSample(); sampling = false;
  if (SAMPLE.startsWith(state.transcript.trim())) { Object.assign(state, { ...blankNote(), id: state.id, created: state.created }); state.mode = 'spill'; openNote(state); }
  setTimeout(talkNow, 350);
});
el.mic.addEventListener('click', () => nextUp(false));
document.addEventListener('input', () => nextUp(false), true);

/* ---------- tooltips ----------
   Pointing at a control with a shortcut names it and shows its key: "Hide marks  H". The first one waits a
   moment; moving to the next while one is showing swaps instantly. Mouse only: a touch shows nothing. The
   name is read live, so it follows the control (Hide marks / Show marks, Start / Stop talking). */
{
  const tip = document.createElement('div'); tip.className = 'tip'; tip.setAttribute('role', 'tooltip'); tip.hidden = true;
  document.body.appendChild(tip);
  let on = null, wait = 0, warmUntil = 0;
  const label = (b) => (b.getAttribute('aria-label') || b.textContent || '').trim();
  const keyOf = (b) => (b.getAttribute('aria-keyshortcuts') || '').split(' ')[0];
  const show = (b) => {
    if (!b.isConnected || b.disabled) return;
    tip.innerHTML = `<span>${esc(label(b))}</span><kbd>${esc(keyOf(b))}</kbd>`;
    tip.hidden = false;
    const r = b.getBoundingClientRect(), t = tip.getBoundingClientRect(), below = r.top < innerHeight / 2;
    tip.style.left = `${Math.round(Math.min(innerWidth - t.width - 8, Math.max(8, r.left + r.width / 2 - t.width / 2)))}px`;
    tip.style.top = `${Math.round(below ? r.bottom + 8 : r.top - t.height - 8)}px`;
    tip.dataset.side = below ? 'below' : 'above';
  };
  const hide = () => { clearTimeout(wait); if (on) warmUntil = performance.now() + 300; on = null; tip.hidden = true; };
  document.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse') return;
    const b = e.target.closest?.('[aria-keyshortcuts]');
    if (!b || b === on) return;
    clearTimeout(wait); on = b;
    if (!tip.hidden || performance.now() < warmUntil) { tip.classList.add('instant'); show(b); }
    else { tip.classList.remove('instant'); wait = setTimeout(() => on === b && show(b), 500); }
  });
  document.addEventListener('pointerout', (e) => { if (on && !on.contains(e.relatedTarget)) hide(); });
  ['pointerdown', 'keydown', 'scroll'].forEach((t) => addEventListener(t, () => { if (on) { warmUntil = 0; clearTimeout(wait); on = null; tip.hidden = true; } }, true));
}

/* ---------- the Mac app: which model gathers ----------
   One row in Settings: a model on this Mac (one the app downloads and runs itself, or one already running
   in Ollama, LM Studio or llama.cpp), or your own key. Until one is ready, a standing pill says so: in the
   app a model isn't optional. The app's side is desktop/app/models.js. */
if (IN_APP) {
  const row = $('modelRow'), pick = $('modelPick'), go = $('modelGo'), bar = $('modelBar'), note = $('modelState'), pill = $('keyNudge');
  const KEY = 'key', gb = (n) => (n / 1e9).toFixed(1);
  let info = null, wanted = null, sig = '', pollT = 0, wasReady = false;
  row.hidden = false;
  const using = () => pref('spill.use', pref('spill.key', '') ? KEY : 'mac');
  const api = (body) => fetch('/api/app/model', body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : undefined)
    .then((r) => r.json()).then(show).catch(() => {});
  function show(d) {
    if (!d || !d.options) return;
    info = d;
    const opts = d.options, first = (opts.find((o) => o.recommended) || opts[0])?.value || KEY;
    const s = JSON.stringify(opts.map((o) => [o.value, o.label, o.state === 'ready']));
    if (s !== sig) {                                // rebuilt only when the list itself changes, so an open menu isn't disturbed
      sig = s;
      const line = (o) => `<option value="${esc(o.value).replace(/"/g, '&quot;')}">${esc(o.label)}${o.kind === 'builtin' && o.state !== 'ready' ? ` (${gb(o.size)} GB download)` : ''}</option>`;
      pick.innerHTML = `<optgroup label="On this Mac">${opts.map(line).join('')}</optgroup><optgroup label="Your account"><option value="${KEY}">Your own key (Anthropic, OpenRouter)</option></optgroup>`;
    }
    const sel = wanted ?? (using() === KEY ? KEY : d.use || first);
    pick.value = sel; if (pick.value !== sel) pick.value = first;
    const o = opts.find((x) => x.value === pick.value), mine = d.use === pick.value, dl = d.download?.value === pick.value ? d.download : null;
    pick.disabled = d.locked;
    $('keyForm').hidden = pick.value !== KEY;
    bar.hidden = !dl; if (dl) bar.firstElementChild.style.width = `${(dl.got / dl.total * 100).toFixed(1)}%`;
    go.hidden = d.locked || !o || o.kind !== 'builtin' || (o.state === 'ready' && mine);
    go.textContent = dl ? 'Cancel' : o?.state === 'partial' ? 'Resume' : o?.state === 'ready' ? 'Use' : 'Download';
    note.textContent = d.locked ? 'Set in the settings file (Kindling Thoughts → Settings File…).'
      : pick.value === KEY ? ''
      : dl ? `Downloading… ${gb(dl.got)} of ${gb(dl.total)} GB. You can keep using Kindling.`
      : mine && d.problem ? d.problem
      : mine && d.starting ? 'Loading the model…'
      : mine && d.ready ? 'Ready. Ideas are gathered on this Mac; nothing you say leaves it.'
      : o?.state === 'gone' ? 'That model isn’t running right now. Start it, or choose another.'
      : o?.kind === 'builtin' && o.state !== 'ready' ? `Downloads once (${gb(o.size)} GB), then runs on this Mac. Nothing you say leaves it.`
      : d.problem || '';
    // the standing pill: what's missing, or how the download is going
    const keyed = using() === KEY, ok = keyed ? !!pref('spill.key', '') : d.ready || d.locked;
    pill.hidden = ok || !settings.hidden;
    pill.querySelector('span').textContent = d.download ? `Getting your model… ${Math.round(d.download.got / d.download.total * 100)}%` : !keyed && d.starting ? 'Loading your model…' : 'Kindling needs a model to gather your ideas.';
    $('nudgeKey').textContent = d.download || (!keyed && d.starting) ? 'Show' : 'Choose a model';
    // a model that has just come up reads what's already on the page
    const ready = keyed ? ok : !!d.ready;
    if (ready && !wasReady && !keyed) regather();
    wasReady = ready;
    clearTimeout(pollT);
    if (d.download || d.starting || !settings.hidden || (!ok && d.use)) pollT = setTimeout(api, 1000);   // also while a chosen model is still on its way up
  }
  pick.addEventListener('change', () => {
    const v = pick.value, o = info?.options.find((x) => x.value === v);
    wanted = v; keep('spill.use', v === KEY ? KEY : 'mac');
    if (v === KEY) api({ use: '' }).then(() => { if (pref('spill.key', '')) regather(); });            // the Mac's model steps down, and its memory is freed
    else if (o && (o.state === 'ready' || o.kind === 'server')) api({ use: v });
    else show(info);                                            // a download waits for its button
  });
  go.addEventListener('click', () => api(info?.download?.value === pick.value ? { cancel: true } : { use: pick.value }));
  $('nudgeKey').addEventListener('click', () => { settingsOpen(true); setTimeout(() => row.scrollIntoView({ block: 'center' }), 320); });
  keyForm.addEventListener('submit', () => setTimeout(() => show(info), 0));
  keyDrop.addEventListener('click', () => setTimeout(() => show(info), 0));
  new MutationObserver(() => { if (!settings.hidden) api(); else if (info) show(info); }).observe(settings, { attributes: true, attributeFilter: ['hidden'] });
  api();
}
