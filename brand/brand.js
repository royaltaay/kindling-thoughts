// The brand page reads its numbers from the app's stylesheet so it can't drift from the product.
import { ACCENTS, DEFAULT_ACCENT } from '../tokens.js';

const root = document.documentElement, $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const tok = (name) => getComputedStyle(root).getPropertyValue(name).trim();

// Read a set of tokens in light and in dark without painting the switch.
function both(names) {
  const was = root.hasAttribute('data-dark'), out = {};
  root.removeAttribute('data-dark'); for (const n of names) out[n] = { light: tok(n) };
  root.setAttribute('data-dark', ''); for (const n of names) out[n].dark = tok(n);
  if (!was) root.removeAttribute('data-dark');
  return out;
}
const px = (v) => { const p = document.createElement('div'); p.style.cssText = `position:absolute;visibility:hidden;width:${v}`; document.body.append(p); const w = p.getBoundingClientRect().width; p.remove(); return Math.round(w * 10) / 10 + 'px'; };

function render() {
  // Type scale
  const sizes = [['--s72', 'Brand page headline (the blank-note headline is set by eye)'], ['--s48', 'Theme names in Talk (36 on a phone)'], ['--s36', 'Draft H1'], ['--s24', 'Wordmark, largest ideas, draft H2'], ['--s21', 'Draft text, ideas, theme names in Write, intro line'], ['--s18', 'Draft on a phone, what you said, smallest ideas'], ['--s16', 'Interface, ideas in Write'], ['--s14', 'Quiet controls, status'], ['--s12', 'Numbers and counts']];
  $('typeScale').innerHTML = '<tr><th>Token</th><th>Value</th><th>Now</th><th>Used for</th></tr>' +
    sizes.map(([n, use]) => `<tr><td><code>${n}</code></td><td><code>${esc(tok(n))}</code></td><td>${tok(n).includes('cqi') ? 'Scales with its column' : px(tok(n))}</td><td>${use}</td></tr>`).join('');

  // Ink and paper, light and dark
  const inks = [['--ink', 'Ink', 'Text, rules, controls'], ['--soft', 'Soft', 'Secondary text'], ['--faint', 'Faint', 'Placeholders, resting controls'], ['--wash', 'Wash', 'Hover fills'], ['--paper', 'Paper', 'Background']];
  const vals = both(inks.map(([n]) => n));
  $('inkSwatches').innerHTML = inks.map(([n, name, use]) => `
    <div class="sw"><div class="sw-chips"><span style="background:${vals[n].light}"></span><span style="background:${vals[n].dark}"></span></div>
    <b>${name}</b><code>${esc(vals[n].light)} · ${esc(vals[n].dark)}</code><small>${use}</small></div>`).join('');

  // Accents
  $('accentSwatches').innerHTML = ACCENTS.map(([name, hex, dark]) => {
    const note = hex === DEFAULT_ACCENT.light ? 'Light default' : hex === DEFAULT_ACCENT.dark ? 'Dark default' : '';
    return `<div class="sw"><div class="sw-chips"><span style="background:${hex}"></span><span style="background:${dark}"></span></div><b>${name}</b><code>${hex} · ${dark}</code><small>${note}</small></div>`;
  }).join('');

  // Space and motion
  const space = [['--gutter', 'Page gutter'], ['--bar', 'Header height'], ['--t-fast', 'Presses, colour'], ['--t', 'A state changing'], ['--t-slow', 'Something travelling'], ['--t-out', 'Leaving (0.7 of --t)'], ['--ease', 'Everything that moves'], ['--spring', 'An idea landing or being ticked']];
  $('spaceTokens').innerHTML = '<tr><th>Token</th><th>Value</th><th>Used for</th></tr>' +
    space.map(([n, use]) => `<tr><td><code>${n}</code></td><td><code>${esc(tok(n))}</code></td><td>${use}</td></tr>`).join('');
  $('motionDemos').innerHTML = [['--t-fast', '--ease'], ['--t', '--ease'], ['--t-slow', '--ease'], ['--t-slow', '--spring']]
    .map(([d, e]) => `<button class="demo" style="--dur:var(${d});--curve:var(${e})"><span></span><code>${d} · ${e}</code></button>`).join('');
}

// Decisions log
let data = { decisions: [] }, area = 'all', showOld = false;
function renderLog() {
  const areas = ['all', ...new Set(data.decisions.map((d) => d.area))];
  $('filters').innerHTML = areas.map((a) => `<button class="chip" data-area="${a}" aria-pressed="${a === area}">${a === 'all' ? 'All' : a[0].toUpperCase() + a.slice(1)}</button>`).join('') +
    `<label class="old"><input type="checkbox" ${showOld ? 'checked' : ''}> Show superseded</label>`;
  const byId = Object.fromEntries(data.decisions.map((d) => [d.id, d]));
  const list = data.decisions.filter((d) => (area === 'all' || d.area === area) && (showOld || d.status !== 'superseded'));
  $('log').innerHTML = list.map((d) => `
    <li class="entry ${d.status}" id="d-${esc(d.id)}">
      <div class="entry-meta"><time>${esc(d.date)}</time><span>${esc(d.area)}</span>${d.status === 'superseded' ? '<span class="tag">Superseded</span>' : ''}</div>
      <h3>${esc(d.title)}</h3>
      <p>${esc(d.decision)}</p>
      ${d.why ? `<p class="why"><b>Why.</b> ${esc(d.why)}</p>` : ''}
      ${d.alternatives ? `<p class="alt"><b>Also considered.</b> ${esc(d.alternatives)}</p>` : ''}
      ${d.supersedes && byId[d.supersedes] ? `<p class="link">Replaces <a href="#d-${esc(d.supersedes)}" data-reveal>${esc(byId[d.supersedes].title)}</a></p>` : ''}
      ${d.supersededBy && byId[d.supersededBy] ? `<p class="link">Replaced by <a href="#d-${esc(d.supersededBy)}">${esc(byId[d.supersededBy].title)}</a></p>` : ''}
    </li>`).join('');
  const current = data.decisions.filter((d) => d.status !== 'superseded').length;
  $('meta').textContent = `${current} current decisions, ${data.decisions.length - current} superseded. Last updated ${data.decisions[0]?.date || ''}.`;
}
$('filters').addEventListener('click', (e) => { const b = e.target.closest('[data-area]'); if (b) { area = b.dataset.area; renderLog(); } });
$('filters').addEventListener('change', (e) => { showOld = e.target.checked; renderLog(); });
$('log').addEventListener('click', (e) => { if (e.target.closest('[data-reveal]') && !showOld) { showOld = true; renderLog(); location.hash = e.target.getAttribute('href'); } });
// Typographic rules
let typo = { rules: [] }, typoStatus = 'all';
const STATUS = { applied: 'Applied', choice: 'Our choice', departure: 'Departure' };
function renderTypo() {
  $('typoAbout').textContent = typo.about || '';
  const counts = typo.rules.reduce((m, r) => (m[r.status] = (m[r.status] || 0) + 1, m), {});
  $('typoFilters').innerHTML = ['all', 'applied', 'choice', 'departure'].map((k) => `<button class="chip" data-status="${k}" aria-pressed="${k === typoStatus}">${k === 'all' ? `All ${typo.rules.length}` : `${STATUS[k]} ${counts[k] || 0}`}</button>`).join('');
  const groups = [...new Set(typo.rules.map((r) => r.group))];
  $('typoRules').innerHTML = groups.map((g) => {
    const rows = typo.rules.filter((r) => r.group === g && (typoStatus === 'all' || r.status === typoStatus));
    if (!rows.length) return '';
    return `<h3>${esc(g)}</h3><ol class="rules">${rows.map((r) => `
      <li class="rule ${r.status}">
        <p class="rule-text">${esc(r.rule)}</p>
        <p class="rule-src"><a href="${esc(r.url)}" rel="noopener" target="_blank">${esc(r.source)}</a><span class="rule-status">${STATUS[r.status]}</span></p>
        <p class="rule-setting"><b>Ours.</b> ${esc(r.setting)}</p>
        ${r.note ? `<p class="rule-note">${esc(r.note)}</p>` : ''}
      </li>`).join('')}</ol>`;
  }).join('');
}
$('typoFilters').addEventListener('click', (e) => { const b = e.target.closest('[data-status]'); if (b) { typoStatus = b.dataset.status; renderTypo(); } });
fetch('typography.json', { cache: 'no-store' }).then((r) => r.json()).then((j) => { typo = j; renderTypo(); });

fetch('decisions.json', { cache: 'no-store' }).then((r) => r.json()).then((j) => { data = j; renderLog(); }).catch(() => { $('log').innerHTML = '<li>Couldn’t load the decision log.</li>'; });

// Appearance toggle (shares the app's saved preference)
const schemeBtn = $('scheme');
const label = () => { schemeBtn.textContent = root.hasAttribute('data-dark') ? 'Light' : 'Dark'; };
schemeBtn.addEventListener('click', () => {
  const dark = !root.hasAttribute('data-dark');
  if (dark) root.setAttribute('data-dark', ''); else root.removeAttribute('data-dark');
  try { localStorage.setItem('spill.scheme', dark ? 'dark' : 'light'); } catch {}
  label();
});
label();
document.fonts?.ready.then(render); render();

// Grid overlay, same as the app: Option+G or the button.
const gridBtn = $('gridToggle');
const flip = () => { const on = document.body.classList.toggle('show-grid'); gridBtn.textContent = on ? 'Hide the grid' : 'Show the grid'; };
gridBtn.addEventListener('click', flip);
addEventListener('keydown', (e) => { if (e.altKey && e.code === 'KeyG') { e.preventDefault(); flip(); } });
