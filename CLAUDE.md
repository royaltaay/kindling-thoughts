# Kindling Thoughts

Voice brain dump → themes and ideas (Claude, `api/extract.js`) → you write the piece yourself in Write mode.
Live at https://kindlingthoughts.com. Pushing to `main` deploys to production (Vercel is linked to GitHub).

## Brand decisions are logged

`brand/decisions.json` is the living history behind https://kindlingthoughts.com/brand.
Whenever a visual, naming, interaction or voice decision is made or changed:
- add an entry at the top (`id`, `date`, `area`, `title`, `decision`, `why`, optional `alternatives`);
- if it replaces an earlier decision, set `supersedes` on the new entry and mark the old one
  `"status": "superseded"` with `supersededBy`. Never delete history;
- put any new visual asset in `brand/assets/` and link it from the Assets section of `brand/index.html`.

Colours, type sizes and motion on the brand page are read live from `style.css`, so token changes
show up there automatically. Shared data tokens (the accent palette) live in `tokens.js`.

## Working notes
- Local: `vercel dev --listen 5190` (the `spill` preview config). The API uses `ANTHROPIC_API_KEY`
  or an `ant auth login` sign-in.
- The draft editor is bundled: edit `src/editor.js`, then `npm run build:editor` and commit `vendor/editor.js`.
- `index.html` has one inline script; after changing it, update its sha256 in `vercel.json`'s CSP.
