// Who may use the model and speech routes.
import { createHash, timingSafeEqual } from 'node:crypto';

// While the hosted Kindling is private, its routes only answer to someone holding the access code
// (ACCESS_CODE). With no code configured (running it yourself) the check is skipped.
const digest = (v) => createHash('sha256').update(String(v)).digest();
export function unlocked(req) {
  const need = process.env.ACCESS_CODE;
  if (!need) return true;
  return timingSafeEqual(digest(req.headers['x-access-code'] || ''), digest(need));
}

// Only pages served by this deployment (or a local server) may spend the keys.
export function allowed(req) {
  const origin = req.headers.origin;
  if (!origin) return req.headers['sec-fetch-site'] === 'same-origin';
  try {
    const o = new URL(origin), host = req.headers['x-forwarded-host'] || req.headers.host;
    return o.host === host || o.hostname === 'localhost' || o.hostname === '127.0.0.1';
  } catch { return false; }
}
