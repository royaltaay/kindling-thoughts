// The brand page reads its numbers from the app's stylesheet so it can't drift from the product.
import { ACCENTS } from '../tokens.js';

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
  const sizes = [['--fs-d', 'Themes (Talk)'], ['--fs-xl', 'Wordmark'], ['--fs-l', 'Ideas in Write, intro line'], ['--fs-prose', 'Draft'], ['--fs', 'Controls, what you said'], ['--fs-s', 'Status, quiet controls']];
  $('typeScale').innerHTML = '<tr><th>Token</th><th>Value</th><th>Now</th><th>Used for</th></tr>' +
    sizes.map(([n, use]) => `<tr><td><code>${n}</code></td><td><code>${esc(tok(n))}</code></td><td>${tok(n).includes('cqi') ? 'Scales with its column' : px(tok(n))}</td><td>${use}</td></tr>`).join('');

  // Ink and paper, light and dark
  const inks = [['--ink', 'Ink', 'Text, rules, controls'], ['--soft', 'Soft', 'Secondary text'], ['--faint', 'Faint', 'Placeholders, resting controls'], ['--wash', 'Wash', 'Hover fills'], ['--paper', 'Paper', 'Background']];
  const vals = both(inks.map(([n]) => n));
  $('inkSwatches').innerHTML = inks.map(([n, name, use]) => `
    <div class="sw"><div class="sw-chips"><span style="background:${vals[n].light}"></span><span style="background:${vals[n].dark}"></span></div>
    <b>${name}</b><code>${esc(vals[n].light)} · ${esc(vals[n].dark)}</code><small>${use}</small></div>`).join('');

  // Accents
  $('accentSwatches').innerHTML = ACCENTS.map(([name, hex]) => {
    const dark = hex === '#1c1915' ? '#ece7df' : `color-mix(in srgb, ${hex} 68%, white)`;
    return `<div class="sw"><div class="sw-chips"><span style="background:${hex}"></span><span style="background:${dark}"></span></div><b>${name}</b><code>${hex}</code><small>${name === 'Cobalt' ? 'Default' : ''}</small></div>`;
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
