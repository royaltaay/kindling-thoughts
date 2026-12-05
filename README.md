# Kindling Thoughts

<img src="brand/assets/social/flame-burn.gif" alt="The Kindling flame, burning from its tip" width="240" align="right">

Brain-dump out loud. Kindling gathers your most important thoughts into an outline, so you can write it up in your own words.

I think best by talking: voice-to-text, rambling, circling back. But I want what I publish to be my own writing. So Kindling gives AI the part it's good at, pulling a ramble into an outline of core ideas and key phrases, and leaves the writing to you.

- **Talk**: press the mic (Chrome or Safari) or just type. Themes, named one level up from what you said, stack up with the specific ideas under them.
- **Write**: draft in your own words. Write about an idea and it's underlined, ticked off and linked back to the outline.

The model only ever gathers notes. It never writes your prose.

## Four ways to use it

**1. Add it to your Dock or Home Screen.** Kindling is a web app: your browser turns [kindlingthoughts.com](https://kindlingthoughts.com) into an app with its own icon and window, and it opens offline. There's nothing to download:

| Where | How |
|---|---|
| **Safari on Mac** | In the menu bar, choose File → Add to Dock. |
| **Chrome** | Click the install icon at the right end of the address bar, or ⋮ → Cast, save and share → Install page as app. |
| **Edge** | ⋯ → Apps → Install this site as an app. |
| **iPhone and iPad** | Tap Share → Add to Home Screen. |
| **Android** | ⋮ → Add to Home screen. |
| **Firefox** | Can't add web apps; use Chrome, Edge or Safari. |

Then add your own [Anthropic](https://console.anthropic.com) or [OpenRouter](https://openrouter.ai) key in Settings: it stays on your device and goes straight from your browser to that provider, never through Kindling. Without a key, a simple built-in picker still pulls out key phrases.

**2. Download the Mac app.** [Kindling-Thoughts-mac-arm64.dmg](https://github.com/royaltaay/kindling-thoughts/releases/latest/download/Kindling-Thoughts-mac-arm64.dmg) (Apple silicon). The same app in its own window, with speech-to-text running on your Mac: Whisper, downloaded once (181 MB) the first time it opens, so your voice never leaves the machine, and a model on your Mac to gather the ideas if you want one. See [The Mac app](#the-mac-app) for the one-time step to open it.

**3. Run it on your own machine.** Free, unlimited, and with a local model completely private. The quickest way is to hand it to a coding agent (Claude Code, Codex, Cursor) with this; it follows [AGENTS.md](AGENTS.md):

```text
Set up Kindling Thoughts to run locally on this machine. Clone https://github.com/royaltaay/kindling-thoughts and follow its AGENTS.md: it needs Node 22 or newer, installs its two dependencies, and asks me which model to use (my Anthropic key, a free local model with Ollama, or none for now). When it's running, open it in my browser.
```

Or do it by hand, below.

**4. Deploy your own copy.** One click makes your own hosted Kindling on [Vercel](https://vercel.com), on your account and your key:

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Froyaltaay%2Fkindling-thoughts&env=ANTHROPIC_API_KEY&envDescription=Your%20Anthropic%20key%2C%20or%20see%20.env.example%20for%20other%20models&envLink=https%3A%2F%2Fgithub.com%2Froyaltaay%2Fkindling-thoughts%2Fblob%2Fmain%2F.env.example)

## The Mac app

Open the downloaded disk image and drag Kindling Thoughts to Applications. The app isn't signed with an Apple developer certificate yet, so the first time, macOS says it can't check it: open **System Settings → Privacy & Security**, scroll to the message about Kindling Thoughts and click **Open Anyway**. After that it opens like any other app.

- **Speech** is transcribed on the Mac by [whisper.cpp](https://github.com/ggml-org/whisper.cpp). Nothing is sent anywhere.
- **Ideas** are gathered by a model you choose in Settings, in one menu. The app can download one and run it itself (Gemma 4, 3 to 5 GB depending on your Mac's memory, run by [llama.cpp](https://github.com/ggml-org/llama.cpp)), so nothing you say leaves the Mac. It also lists any model already running in Ollama, LM Studio or llama.cpp, or you can use your own Anthropic or OpenRouter key. While you talk, the model reads at real pauses and when you stop, not after every phrase.
- **Updates**: the app checks for a newer release when it opens and offers the download (also **Kindling Thoughts → Check for Updates…**). Drag the new one over the old; your notes and models stay.
- **Kindling Thoughts → Settings File…** opens a small text file for anything the menu doesn't cover (another provider, a different Whisper model). A provider set there overrides the menu. Save, then quit and reopen.

To build it yourself: `cd desktop && npm install && npm run whisper && npm run llama && npm run dist` (needs Xcode's command line tools). The app is the same page and `server.js`, wrapped with Electron; see `desktop/app/main.js`.

## Run it on your own machine

You need [Node.js](https://nodejs.org) 22 or newer.

```bash
git clone https://github.com/royaltaay/kindling-thoughts && cd kindling-thoughts
npm install --omit=dev   # the two packages it runs on
cp .env.example .env      # then pick a model in .env (below)
npm start                 # → http://127.0.0.1:5190
```

Notes are saved in your browser's local storage. Nothing leaves your machine except what goes to the model and speech-to-text you chose (see Privacy).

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

## Choose your speech-to-text

By default the browser transcribes. To use your own, set `KINDLING_STT=openai` and point it at any service with OpenAI's `/audio/transcriptions` API. The app then records what you say, cuts it into pieces at natural pauses, and sends each piece to that service; text appears as each piece comes back. Silence is never sent.

| | `KINDLING_STT_BASE_URL` | `KINDLING_STT_MODEL` |
|---|---|---|
| **whisper.cpp** server (local) | `http://localhost:8080/v1` | `whisper-1` |
| **speaches** / faster-whisper (local) | `http://localhost:8000/v1` | e.g. `Systran/faster-whisper-small` |
| **Groq** (hosted, fast) | `https://api.groq.com/openai/v1` | `whisper-large-v3-turbo` + `KINDLING_STT_API_KEY` |
| **OpenAI** | `https://api.openai.com/v1` | `whisper-1` + `KINDLING_STT_API_KEY` |

With a local model and local speech-to-text, nothing you say or write leaves your machine.

## Privacy

- **Your notes** stay in your browser.
- **Your own key**, if you add one in Settings, stays in your browser and is sent only to its provider.
- **The model** sees only the transcript and the outline so far. With a local model (Ollama, LM Studio), nothing leaves your machine for it.
- **Speech-to-text** by default uses your browser's built-in recognition: Chrome sends audio to Google to transcribe it, and Safari uses Apple's service. Set your own (above) to keep it on your machine.

## Host it

It deploys to [Vercel](https://vercel.com) as is: a static page plus two functions in `api/`. Set the same `KINDLING_*` variables (or `ANTHROPIC_API_KEY`) in the project's environment. To keep strangers from spending your key, set `ACCESS_CODE`; people then enter it in Settings before the model answers. Anyone can still use their own key.

## How it's put together

| File | What it is |
|---|---|
| `index.html`, `style.css`, `app.js` | The whole app. No framework, no build step. |
| `extract.js` | The built-in phrase picker used when there's no model. |
| `notes.js` | The prompt, limits and clean-up for gathering notes, shared by the server and the browser. |
| `byok.js` | Asks Anthropic or OpenRouter straight from the browser when you've added your own key. |
| `sw.js` | The service worker that lets the installed app open offline. |
| `api/extract.js` | Gathers themes and ideas from what you said. |
| `api/transcribe.js` | Turns a recorded piece of speech into text, when you use your own speech-to-text. |
| `lib/model.js`, `lib/speech.js` | Talk to whichever model and speech-to-text you configured. |
| `server.js` | The local server behind `npm start`. It serves the page with the same headers as the hosted version. |
| `src/editor.js` | The draft editor. Edit it, then `npm run build:editor` to rebuild `vendor/editor.js`. |
| `brand/` | The brand page and its decision log. |

## License

[MIT](LICENSE). Fork it, change it, run it.
