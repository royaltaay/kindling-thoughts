const F = 'M32 6C38 18 48 26 48 40A16 16 0 0 1 16 40C16 26 26 18 32 6Z';   // a plain symmetric flame
const at = (s, cy = 56) => `translate(32 ${cy}) scale(${s}) translate(-32 -${cy})`;
const pixel = () => {
  const rows = ['....#...', '...##...', '...###..', '..####..', '.######.', '.######.', '.##..##.', '.##..##.', '..####..'];
  return rows.flatMap((r, y) => [...r].map((c, x) => c === '#' ? `<rect x="${8 + x * 6}" y="${5 + y * 6}" width="6" height="6" fill="var(--ink)"/>` : '')).join('');
};
const marks = [
  { name: 'Kindling', note: 'The literal name: a small flame catching on two crossed sticks.',
    svg: `<path transform="${at(.72, 40)}" d="M32 4C35 14 46 20 46 34A14 14 0 0 1 18 34C18 26 22 21 26 17C26 22 28 25 31 26C30 19 30 11 32 4Z" fill="var(--ink)"/>
          <path d="M14 56L50 44M14 44L50 56" stroke="var(--ink)" stroke-width="5" stroke-linecap="round"/>` },
  { name: 'Match', note: 'One idea, struck. A flame head on a matchstick.',
    svg: `<rect x="29.5" y="30" width="5" height="30" rx="2.5" fill="var(--ink)"/>
          <path d="M32 4C36 11 42 15 42 23A10 10 0 0 1 22 23C22 15 28 11 32 4Z" fill="var(--accent)"/>` },
  { name: 'Two tongues', note: 'Two overlapping flames: what you said, and what you write from it.',
    svg: `<path d="M38 6C48 20 54 32 50 44C48 53 41 58 32 58Z" fill="var(--accent)"/>
          <path d="M26 12C30 28 44 32 44 45A12 12 0 0 1 20 45C20 34 28 29 26 12Z" fill="var(--ink)"/>` },
  { name: 'Rings', note: 'Three nested outlines, a flame growing from a spark.',
    svg: [1, .66, .33].map((s) => `<path transform="${at(s)}" d="${F}" fill="none" stroke="var(--ink)" stroke-width="${3 / s}" stroke-linejoin="round"/>`).join('') },
  { name: 'Geometric', note: 'A triangle on a circle, with an ember cut from the base.',
    svg: `<path d="M16 42L32 4L48 42A16 16 0 0 1 16 42Z" fill="var(--ink)"/><circle cx="32" cy="44" r="5.5" fill="var(--accent)"/>` },
  { name: 'Lean', note: 'An asymmetric flame bending in a draft, with a second tongue.',
    svg: `<path d="M24 58C12 52 10 38 18 28C18 34 21 37 24 38C20 26 26 14 36 6C34 16 40 22 46 30C52 40 50 54 40 58Z" fill="var(--ink)"/>` },
  { name: 'One line', note: 'A single stroke that curls back into itself, like a thought turning over.',
    svg: `<path d="M26 57C14 52 13 37 22 27C28 20 29 13 27 6C40 14 50 27 47 41C45 51 37 58 30 56C24 54 24 46 30 42C34 39 36 36 35 32" fill="none" stroke="var(--ink)" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>` },
  { name: 'Pixel', note: 'A flame set on a grid, with a hollow core. Crisp at tiny sizes.',
    svg: pixel() },
  { name: 'Flame and dot', note: 'Pairs with the app icon’s k and blue dot: a flame and its ember.',
    svg: `<path transform="translate(-7 0)" d="${F}" fill="var(--ink)"/><circle cx="51" cy="52" r="5.5" fill="var(--accent)"/>` },
  { name: 'Tile', note: 'An app-icon tile: the flame cut out of ink, with a blue heart.',
    svg: `<rect x="4" y="4" width="56" height="56" rx="14" fill="var(--ink)"/>
          <path transform="${at(.74, 52)}" d="${F}" fill="var(--paper)"/>
          <path transform="${at(.3, 52)}" d="${F}" fill="var(--accent)"/>` },
];
const svg = (m) => `<svg viewBox="0 0 64 64" aria-hidden="true">${m.svg}</svg>`;
document.getElementById('grid').innerHTML = marks.map((m, i) => `
  <section class="card">
    <div class="hero">${svg(m)}</div>
    <div class="meta">
      <b><span>${String(i + 1).padStart(2, '0')}</span>${m.name}</b>
      <p>${m.note}</p>
      <div class="row">
        <div class="chip">${svg(m)}<span class="slash">/</span>Remote work essay</div>
      </div>
      <div class="row" style="margin-top:8px">
        <div class="chip dark">${svg(m)}<span class="slash">/</span>Remote work</div>
        <div class="chip tiny">${svg(m)}</div>
      </div>
    </div>
  </section>`).join('');
