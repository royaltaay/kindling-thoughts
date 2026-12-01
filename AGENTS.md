# Setting up Kindling Thoughts (for coding agents)

You've been asked to get Kindling Thoughts running on this machine. It's a small web app: talk or type a
brain dump, a model gathers it into an outline of themes and ideas, and the person writes the piece in their
own words. It runs locally with `npm start`: plain Node, two dependencies, no build step, no database.

(`CLAUDE.md` is for working on the code; this file is for setting it up.)

Work through these steps in order. Keep the person in the loop at step 3; everything else you can do yourself.

## 1. Check Node

`node --version` must be 22 or newer. If it isn't, stop and tell the person how to get it
(https://nodejs.org, or their version manager). Don't upgrade system software without asking.

## 2. Get the code

```bash
git clone https://github.com/royaltaay/kindling-thoughts
cd kindling-thoughts
npm install --omit=dev
cp .env.example .env
```

If you're already inside a clone, skip the clone.

## 3. Choose the model (ask the person)

Ask which they want, with these three choices, and set the matching lines in `.env` (uncomment them):

- **Claude (best results).** Needs an Anthropic API key from https://console.anthropic.com. Ask them to paste
  it into `.env` as `ANTHROPIC_API_KEY=` themselves, or to run `ant auth login` if they have the Anthropic
  CLI. Never ask them to send the key to you in chat, and never print, log or commit it.
- **Free and fully local, with Ollama.** Needs https://ollama.com installed and running. Then
  `ollama pull qwen2.5:14b` (about 9 GB; ask before starting a download that size, and suggest
  `qwen2.5:7b` for a machine with less than 16 GB of memory). Set:
  ```env
  KINDLING_PROVIDER=openai
  KINDLING_BASE_URL=http://localhost:11434/v1
  KINDLING_MODEL=qwen2.5:14b
  ```
- **No model for now.** Set `KINDLING_PROVIDER=none` in `.env`. The app still works with a simple built-in
  phrase picker, and the person can add their own key later in the app's Settings. (Without this line, an
  `ANTHROPIC_API_KEY` already in their shell, or an `ant auth login` sign-in, would quietly be used.)

`.env.example` has other options (LM Studio, OpenRouter, local speech-to-text); mention them only if asked.

## 4. Start it

First check port 5190 is free (`lsof -iTCP:5190 -sTCP:LISTEN` prints nothing). If it's taken, pick the next
free port and use `PORT=<port> npm start` throughout; if you skip the check, `npm start` says
"Port 5190 is already in use" and exits.

```bash
npm start
```

Run it in the background or a separate terminal: it keeps running. It prints three lines, for example:

```
Kindling Thoughts: http://127.0.0.1:5190
Model: anthropic · claude-opus-5-5
Speech: the browser's own
```

Check the `Model:` line matches what the person chose: `Model: none (…)` for no model, `anthropic · …` for
Claude (it warns if no key was found), `openai · qwen2.5:14b at http://localhost:11434/v1` for Ollama.

## 5. Hand it over

Open the address it printed in the person's browser (Chrome or Safari, so the mic works) and tell them:

- Press **Start talking** and talk it out; ideas gather on the left. Switch to **Write** to draft in their own words.
- Notes are saved in the browser, on this machine only.
- To stop it: Ctrl-C in its terminal, or `lsof -tiTCP:5190 -sTCP:LISTEN | xargs kill` (use its port).
- To run it again later: `cd kindling-thoughts && npm start`.

If the page says "No model connected", the model in `.env` couldn't be reached: the terminal running
`npm start` says why (a missing key, Ollama not running, a model not pulled).
