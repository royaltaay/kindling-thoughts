// Speech-to-text for one short piece of recorded speech. GET says which kind of speech-to-text this
// deployment uses ("browser" or "server"), so the page knows whether to record or let the browser listen,
// and whether the service needs WAV ("format").
import { allowed, unlocked } from '../lib/guard.js';
import { sttMode, sttFormat, sttLive, transcribe } from '../lib/speech.js';
import { ModelError } from '../lib/model.js';

const MAX_BYTES = 4_000_000;   // under the host's 4.5MB request limit; a 20s piece is far smaller

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') return res.status(200).json({ mode: sttMode(), ...(sttFormat() ? { format: sttFormat() } : {}), ...(sttMode() === 'server' && sttLive() ? { live: true } : {}) });
  if (req.method !== 'POST') return res.status(405).json({ error: 'GET or POST' });
  if (!allowed(req)) return res.status(403).json({ error: 'forbidden' });
  if (!unlocked(req)) return res.status(401).json({ error: 'locked' });
  if (sttMode() !== 'server') return res.status(503).json({ error: 'no_model' });
  const type = String(req.headers['content-type'] || '');
  if (!type.startsWith('audio/')) return res.status(415).json({ error: 'audio only' });

  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > MAX_BYTES) return res.status(413).json({ error: 'too_long' }); chunks.push(c); }
  if (!size) return res.status(200).json({ text: '' });

  try {
    return res.status(200).json({ text: await transcribe(Buffer.concat(chunks), type) });
  } catch (err) {
    const kind = err instanceof ModelError ? err.kind : 'failed';
    if (kind !== 'busy') console.error(`transcribe: ${kind}${err?.message && err.message !== kind ? ` (${err.message})` : ''}`);
    return res.status(kind === 'busy' ? 429 : kind === 'no_model' ? 503 : 502).json({ error: kind });
  }
}
