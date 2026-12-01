// Every mark sits in a 48×48 box. Rings are built on a 4-unit grid; pixels on their own cell grid.
const S = 48;
const gridLines = (step, x0 = 0, y0 = 0, x1 = S, y1 = S) => {
  let d = '';
  for (let x = x0; x <= x1 + .01; x += step) d += `M${x} ${y0}V${y1}`;
  for (let y = y0; y <= y1 + .01; y += step) d += `M${x0} ${y}H${x1}`;
  return `<path class="guide" d="${d}"/>`;
};

/* ---------- rings: a circle and two tangents from an apex twice its radius above the centre ---------- */
const drop = (cx, cy, R) => {
  const k = .8660254 * R;
  return `M${cx} ${cy - 2 * R}L${cx + k} ${cy - R / 2}A${R} ${R} 0 1 1 ${cx - k} ${cy - R / 2}Z`;
};
const guideCircle = (cx, cy, R) => `<circle class="guide c" cx="${cx}" cy="${cy}" r="${R}"/>`;
const ring = (cx, cy, R, w) => `<path d="${drop(cx, cy, R)}" fill="none" stroke="var(--ink)" stroke-width="${w}" stroke-linejoin="round"/>`;
const fill = (cx, cy, R, c) => `<path d="${drop(cx, cy, R)}" fill="${c}"/>`;
const rings = [
  { name: 'Concentric', note: 'Three rings on one centre, radii 12, 8 and 4 on a 4-unit grid. Even gaps all round.',
    svg: () => gridLines(4) + [12, 8, 4].map((R) => guideCircle(24, 28, R) + ring(24, 28, R, 2)).join('') },
  { name: 'Rising', note: 'The same three rings standing on one baseline, so the flame grows upward from the fire.',
    svg: () => gridLines(4) + [[12, 28], [8, 32], [4, 36]].map(([R, cy]) => guideCircle(24, cy, R) + ring(24, cy, R, 2)).join('') },
  { name: 'Bands', note: 'Solid bands instead of outlines: ink, paper, and a blue heart. Holds up best when small.',
    svg: () => gridLines(4) + fill(24, 28, 12, 'var(--ink)') + fill(24, 28, 8, 'var(--paper)') + fill(24, 28, 4, 'var(--accent)') + [12, 8, 4].map((R) => guideCircle(24, 28, R)).join('') },
  { name: 'Ember rings', note: 'Two outlines around a solid blue ember: the spark at the centre of the thought.',
    svg: () => gridLines(4) + ring(24, 28, 12, 2) + ring(24, 28, 8, 2) + fill(24, 28, 4, 'var(--accent)') + [12, 8, 4].map((R) => guideCircle(24, 28, R)).join('') },
  { name: 'Rising ember', note: 'Rings on one baseline, with the smallest filled blue like the hottest part of the fire.',
    svg: () => gridLines(4) + ring(24, 28, 12, 2) + ring(24, 32, 8, 2) + fill(24, 36, 4, 'var(--accent)') + [[12, 28], [8, 32], [4, 36]].map(([R, cy]) => guideCircle(24, cy, R)).join('') },
];

/* ---------- pixels: # ink, o accent, . empty ---------- */
const refined = ['....#....', '...##....', '...###...', '..####.#.', '..######.', '.#######.', '.###.####', '####..###', '###...###', '.##...##.', '..#####..'];
const fillCore = (rows) => rows.map((r, y) => y < 5 ? r : r.replace(/^(\.*#+)(\.+)(#)/, (m, a, b, c) => a + 'o'.repeat(b.length) + c));
const P = {
  refined,
  chunky: ['...#...', '..##...', '..###.#', '.######', '###.###', '##..###', '##...##', '.#####.'],
  core: fillCore(refined),
  tip: refined.map((r, y) => y < 3 ? r.replace(/#/g, 'o') : r),
};
const cells = (rows, draw, pad = 4) => {
  const cols = rows[0].length, n = rows.length, cell = (S - 2 * pad) / Math.max(cols, n);
  const x0 = (S - cols * cell) / 2, y0 = (S - n * cell) / 2;
  let out = gridLines(cell, x0, y0, x0 + cols * cell, y0 + n * cell);
  rows.forEach((r, y) => [...r].forEach((c, x) => {
    if (c !== '.') out += draw(x0 + x * cell, y0 + y * cell, cell, c === 'o' ? 'var(--accent)' : 'var(--ink)');
  }));
  return out;
};
const sq = (x, y, s, c) => `<rect x="${x}" y="${y}" width="${s + .02}" height="${s + .02}" fill="${c}"/>`;
const pixels = [
  { name: 'Refined', note: 'A 9 × 11 grid. The flame leans, throws a small tongue, and its hollow core is a flame too.', svg: () => cells(P.refined, sq) },
  { name: 'Chunky', note: 'Fewer, bigger cells on a 7 × 8 grid. Reads instantly at 16px.', svg: () => cells(P.chunky, sq) },
  { name: 'Blue core', note: 'The refined flame with its inner flame burning blue.', svg: () => cells(P.core, sq) },
  { name: 'Blue tip', note: 'The tip of the flame burns blue, the hottest point leading upward.', svg: () => cells(P.tip, sq) },
  { name: 'Dot matrix', note: 'The blue-core flame drawn in round dots, like a display.',
    svg: () => cells(P.core, (x, y, s, c) => `<circle cx="${x + s / 2}" cy="${y + s / 2}" r="${s * .42}" fill="${c}"/>`) },
  { name: 'LED', note: 'Square cells with a hairline gap between them. More texture, still crisp.',
    svg: () => cells(P.core, (x, y, s, c) => `<rect x="${x + s * .07}" y="${y + s * .07}" width="${s * .86}" height="${s * .86}" rx="${s * .08}" fill="${c}"/>`) },
  { name: 'Tile', note: 'The chunky flame cut out of an ink app tile.',
    svg: () => `<rect x="2" y="2" width="44" height="44" rx="11" fill="var(--ink)"/>` + cells(P.chunky, (x, y, s) => sq(x, y, s, 'var(--paper)'), 11) },
];

const svg = (m) => `<svg viewBox="0 0 ${S} ${S}" aria-hidden="true">${m.svg()}</svg>`;
const card = (m, i) => `
  <section class="card">
    <div class="hero">${svg(m)}</div>
    <div class="meta">
      <b><span>${String(i + 1).padStart(2, '0')}</span>${m.name}</b>
      <p>${m.note}</p>
      <div class="row"><div class="chip">${svg(m)}<span class="slash">/</span>Remote work essay</div></div>
      <div class="row" style="margin-top:8px">
        <div class="chip dark">${svg(m)}<span class="slash">/</span>Remote work</div>
        <div class="chip tiny">${svg(m)}</div>
      </div>
    </div>
  </section>`;
document.getElementById('rings').innerHTML = rings.map(card).join('');
document.getElementById('pixels').innerHTML = pixels.map(card).join('');
const btn = document.getElementById('gridBtn');
btn.addEventListener('click', () => {
  const on = document.body.classList.toggle('guides');
  btn.setAttribute('aria-pressed', on); btn.textContent = on ? 'Grid on' : 'Grid off';
});
