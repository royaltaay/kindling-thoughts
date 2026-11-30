# Kindling Thoughts

Brain-dump out loud. Kindling gathers your most important thoughts into an outline, so you can write it up in your own words.

- **Talk**: press the mic (Chrome or Safari) or just type. Themes, named one level up from what you said, stack up with the specific ideas under them.
- **Write**: draft in your own words. Write about an idea and it's underlined, ticked off and linked back to the outline.

The model only ever gathers notes. It never writes your prose.

## Run it on your own machine

You need [Node.js](https://nodejs.org) 22 or newer.

```bash
git clone <your fork> kindling && cd kindling
npm install
cp .env.example .env      # then pick a model in .env (below)
npm start                 # → http://localhost:5190
```

Notes are saved in your browser's local storage. Nothing leaves your machine except the transcript you send to the model you chose, and the audio your browser's speech recognition sends (see Privacy).

Without any model configured, the app still works: a simple built-in picker pulls key phrases from what you said, without themes.

## Choose your model

Set these in `.env`. Any model that can return JSON works; larger models give better themes.

| | `KINDLING_PROVIDER` | `KINDLING_BASE_URL` | `KINDLING_MODEL` | Key |
|---|---|---|---|---|
| **Claude** (default) | `anthropic` | – | `claude-opus-5-5` | `ANTHROPIC_API_KEY`, or sign in with `ant auth login` |
| **Ollama** (local) | `openai` | `http://localhost:11434/v1` | e.g. `qwen2.5:14b` | – |
| **LM Studio** (local) | `openai` | `http://localhost:1234/v1` | the model id it shows | – |
| **OpenRouter, OpenAI, llama.cpp…** | `openai` | the API's `/v1` URL | the model name | `KINDLING_API_KEY` |

For a fully local setup with [Ollama](https://ollama.com):

```bash
ollama pull qwen2.5:14b
```
```env
KINDLING_PROVIDER=openai
KINDLING_BASE_URL=http://localhost:11434/v1
KINDLING_MODEL=qwen2.5:14b
```

When `npm start` runs it prints which model it's using. If the model can't be reached, the app falls back to the built-in picker and the terminal says why.

To use it from your phone on the same network, start it with `HOST=0.0.0.0 npm start` and open your computer's address on port 5190. (Voice in the browser needs HTTPS or localhost, so on a phone, typing works but the mic may not.)

## Privacy

- **Your notes** stay in your browser.
- **The model** sees only the transcript and the outline so far. With a local model (Ollama, LM Studio), nothing leaves your machine for it.
- **Speech-to-text** uses your browser's built-in recognition. Chrome sends audio to Google to transcribe it, and Safari uses Apple's service. If that matters to you, type instead; local transcription is on the roadmap.

## Host it

It deploys to [Vercel](https://vercel.com) as is: a static page plus one function, `api/extract.js`. Set the same `KINDLING_*` variables (or `ANTHROPIC_API_KEY`) in the project's environment. To keep strangers from spending your key, set `ACCESS_CODE`; people then enter it in Settings before the model answers.

## How it's put together

| File | What it is |
|---|---|
| `index.html`, `style.css`, `app.js` | The whole app. No framework, no build step. |
| `extract.js` | The built-in phrase picker used when there's no model. |
| `api/extract.js` | The one API route: gathers themes and ideas, and powers "tighten" and "say it your way". |
| `lib/model.js` | Talks to whichever model you configured. |
| `server.js` | The local server behind `npm start`. It serves the page with the same headers as the hosted version. |
| `src/editor.js` | The draft editor. Edit it, then `npm run build:editor` to rebuild `vendor/editor.js`. |
| `brand/` | The brand page and its decision log. |
