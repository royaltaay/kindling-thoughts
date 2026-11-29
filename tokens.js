// Tokens shared by the app and the brand page (/brand). Colours, type and motion live in style.css as
// CSS custom properties; this file holds the few that scripts need as data.
// Each accent: [name, light-mode colour, dark-mode colour]. The light colour is its id.
export const ACCENTS = [
  ['Cobalt', '#1f3fff', '#7b8cff'],
  ['Signal red', '#e4002b', '#ff4a5a'],
  ['Orange', '#d9480f', '#f0692a'],
  ['Forest', '#0b7a4f', '#43b581'],
  ['Violet', '#6a2ff0', '#a78bfa'],
  ['Ink', '#1c1915', '#ece7df'],
];
// Each appearance keeps its own accent. Light defaults to cobalt, dark to orange.
export const DEFAULT_ACCENT = { light: '#1f3fff', dark: '#d9480f' };
