# Try free, subscribe, or run it yourself

The plan for how people get Kindling Thoughts. Nothing here is built yet beyond what's marked done.

## The three paths

The first page offers all three, in this order of weight:

1. **Try it free.** Start talking right away on kindlingthoughts.com, with no account. The hosted model and
   speech-to-text, up to a small daily allowance.
2. **Subscribe.** A larger allowance, and (later) notes that follow you across devices. Needs an account
   and payment.
3. **Run it yourself.** Fork the code, bring your own model and speech-to-text, run it on your machine.
   Free, unlimited, private. Linked from the first page for anyone technical.

## Where things stand

| | Status |
|---|---|
| Any model, chosen by config (`lib/model.js`) | Done |
| Any speech-to-text, chosen by config (`lib/speech.js`) | Done |
| `npm start` runs it locally, no host account needed | Done |
| README and `.env.example` for running it yourself | Done |
| Licence | **Open: needs a decision** |
| Public repository | Not yet (private today) |
| Free allowance without an account | Not started |
| Accounts | Not started (sign-in is on hold) |
| Payments | Not started |
| Notes synced across devices | Not started |
| Mac app with on-device speech-to-text (`desktop/`) | Done; not notarized |

## Steps

### 1. Make "run it yourself" real
- Choose a licence. AGPL lets anyone fork, run and change it, but anyone who hosts a modified copy for others
  must share their changes, which protects the hosted product. MIT is the most permissive. **Decision needed.**
- Decide what a fork inherits: the Kindling Thoughts name, the flame and the domain links. Either keep them
  (fine for personal use) or note in the README that public hosted forks should rename.
- Make the repository public.
- Add a "Run it yourself" link on the first page, next to "New here? Try a sample", pointing to the repo.

### 2. Try free, without an account
Replace the access code with a daily allowance, so anyone can try the hosted version and the shared keys
can't be drained.
- **What's metered:** minutes of recorded speech (when the hosted site uses server speech-to-text) and
  outline requests. Typing and the built-in picker are always free.
- **Who's counted:** an anonymous id kept in the browser, plus a per-network cap so clearing storage doesn't
  reset it. No personal data.
- **Where counts live:** a small key-value store with expiring keys, checked in `lib/guard.js` before a
  model or speech call. When the allowance runs out, the API answers "used up" and the page falls back to
  the built-in picker, saying so in the one status line, with a link to subscribe or run it yourself.
- **Numbers to set:** for example, 10 minutes of talking and 20 outlines a day. **Decision needed.**
- Self-hosted copies skip all of this: no store configured means no allowance.

### 3. Subscribe
- **Accounts:** sign in with email or a passkey, ending the sign-in hold. Stays optional: trying it free never
  needs one.
- **Payments:** a monthly plan through a hosted checkout and billing portal. A webhook records who is
  subscribed, and `lib/guard.js` gives subscribers the larger allowance.
- **Price and allowance:** **decision needed.**
- Settings gets an Account row: sign in, plan, manage billing. The access-code row goes away.

### 4. Notes across devices (the subscriber feature with the most pull)
- Today notes live in one browser (`localStorage`, up to three). Subscribers' notes would also sync to a
  database, with local storage kept as the offline copy.
- The three-note limit could lift for subscribers.
- This is the largest piece of work and can follow the first paid version.

### 5. A Mac app (done, 2026-12-04)
- The same web app wrapped with Electron (`desktop/`): it runs the local server in its own window, with
  speech-to-text on the Mac (a bundled whisper.cpp server, model downloaded on first open). Electron rather
  than Tauri because the server is Node and Electron carries Node; no rewrite, no second runtime to bundle.
- Downloaded from a GitHub release, linked from the first page on a Mac. Ad-hoc signed: people click
  Open Anyway once. An Apple Developer ID ($99 a year) and notarization would remove that step. **Decision needed.**
- Still to do: choosing the speech and kindling models in the Settings panel (today a settings file), an
  Intel build, and updates (today you download the new version).

## Costs to watch
- The hosted model and speech-to-text are paid per use, so the free allowance is a cost to set deliberately.
- Speech-to-text is usually billed per minute of audio; the app never sends silence, which keeps it down.
- Self-hosters pay nothing to us and nothing to anyone if they run everything locally.

## Decisions needed
1. Licence (AGPL or MIT, or another).
2. Whether forks keep the name and flame.
3. Free allowance numbers.
4. Subscription price and what it includes (allowance only, or sync too).
5. When to lift the sign-in hold.
