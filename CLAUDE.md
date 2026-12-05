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
- Local: `npm start` (plain Node, reads `.env`; the `spill-local` preview config runs it on 5191) or
  `vercel dev --listen 5190` (the `spill` preview config). The model is chosen by `KINDLING_*` env vars
  (see `.env.example`, `lib/model.js`); the default is Claude via `ANTHROPIC_API_KEY` or `ant auth login`.
- `api/` holds only routes (Vercel turns every file there into a function); shared server code lives in `lib/`.
- The draft editor is bundled: edit `src/editor.js`, then `npm run build:editor` and commit `vendor/editor.js`.
- The Mac app lives in `desktop/` (Electron around the same page and `server.js`, plus bundled whisper.cpp and
  llama.cpp servers; never deployed to Vercel). The model menu in Settings is app-only: `desktop/app/models.js`
  behind `/api/app/model`, which the page calls only when `IN_APP`. Build: `cd desktop && npm run whisper && npm run llama`
  once, then `npm run dist`; bump `desktop/package.json`'s version and tag the release `mac-vX.Y.Z` (the app's update check reads it); upload
  `desktop/dist/Kindling-Thoughts-mac-arm64.dmg` to a GitHub release under that exact name, which the site's
  "Download for Mac" pill links to (`releases/latest/download/…`). It is ad-hoc signed, not notarized.
- `index.html` has one inline script; after changing it, update its sha256 in `vercel.json`'s CSP.
