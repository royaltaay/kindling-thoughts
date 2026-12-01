// Your own key. When you've added one in Settings, the page asks the model itself, straight from this
// browser to the provider: the key stays on this device and never passes through Kindling's server, and
// the usage is on your account. Anthropic keys (sk-ant-…) go to Claude; OpenRouter keys (sk-or-…) go to
// whichever model you name there. Same prompt and clean-up as the hosted model (notes.js).
import { SYSTEM, JSON_ONLY, userMessage, shape, firstJSON } from './notes.js';

export const PROVIDERS = {
  anthropic: { name: 'Anthropic', model: 'claude-sonnet-5-5' },
  openrouter: { name: 'OpenRouter', model: 'anthropic/claude-sonnet-4.5' },
};
export const providerOf = (key) => (/^sk-ant-/.test(key) ? 'anthropic' : /^sk-or-/.test(key) ? 'openrouter' : null);

// Failures in the page's terms: refused (the key), busy, unreachable (network, blocked), failed (anything else).
export class KeyError extends Error { constructor(kind, message) { super(message || kind); this.kind = kind; } }

export async function askWithKey({ key, model, text, page }) {
  const p = providerOf(key);
  if (!p) throw new KeyError('refused', 'not a key Kindling knows');
  const user = userMessage(text, page), m = (model || '').trim() || PROVIDERS[p].model;
  let r;
  try {
    r = p === 'anthropic'
      ? await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST', signal: AbortSignal.timeout(60_000),
        headers: {
          'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',   // Anthropic's opt-in for calls made from a browser
        },
        body: JSON.stringify({ model: m, max_tokens: 2000, system: SYSTEM + JSON_ONLY, messages: [{ role: 'user', content: user }] }),
      })
      : await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST', signal: AbortSignal.timeout(60_000),
        headers: { 'content-type': 'application/json', authorization: `Bearer ${key}`, 'X-Title': 'Kindling Thoughts' },
        body: JSON.stringify({
          model: m, max_tokens: 2000, temperature: 0.2, response_format: { type: 'json_object' },
          messages: [{ role: 'system', content: SYSTEM + JSON_ONLY }, { role: 'user', content: user }],
        }),
      });
  } catch (err) {
    throw new KeyError(err?.name === 'TimeoutError' ? 'failed' : 'unreachable', err?.message);
  }
  if (r.status === 401 || r.status === 403) throw new KeyError('refused');
  if (r.status === 402) throw new KeyError('refused', 'no credit left on this key');
  if (r.status === 429 || r.status === 529) throw new KeyError('busy');
  if (r.status === 404) throw new KeyError('failed', `no model "${m}"`);
  if (!r.ok) throw new KeyError('failed', `${r.status}`);
  const data = await r.json();
  const reply = p === 'anthropic'
    ? (data?.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('')
    : data?.choices?.[0]?.message?.content ?? '';
  const out = firstJSON(reply);
  if (!out) throw new KeyError('failed', 'the model replied in the wrong shape');
  return shape(out, page);
}
