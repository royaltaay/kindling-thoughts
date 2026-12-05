// Speech-to-text, your choice. By default the browser transcribes (Chrome and Safari send the audio to
// their own services). Point Kindling at any transcription API that speaks OpenAI's
// /audio/transcriptions instead, and the app records short pieces of speech and sends them here:
// OpenAI or Groq, or fully on your own machine with whisper.cpp's server or speaches (faster-whisper).
//
//   KINDLING_STT           browser (default) | openai
//   KINDLING_STT_BASE_URL  e.g. https://api.openai.com/v1, http://localhost:8000/v1
//   KINDLING_STT_MODEL     e.g. whisper-1, whisper-large-v3-turbo, Systran/faster-whisper-small
//   KINDLING_STT_API_KEY   if the service needs one
//   KINDLING_STT_LANGUAGE  optional, e.g. en (otherwise the model detects it)
//   KINDLING_STT_FORMAT    wav, for a service that only reads WAV (whisper.cpp's server without ffmpeg):
//                          the page converts each piece to 16 kHz WAV before sending it
import { ModelError } from './model.js';

export const sttMode = () => ((process.env.KINDLING_STT || 'browser').toLowerCase() === 'openai' ? 'server' : 'browser');

// Words as you speak: the page also sends each piece while it's still being said, a second or so apart, and
// shows the result faintly until the piece is finished. Only worth it where transcribing is free and fast
// (a model on this machine), so it is off unless KINDLING_STT_LIVE=1.
export const sttLive = () => /^(1|true|yes)$/i.test(process.env.KINDLING_STT_LIVE || '');
export const sttFormat = () => ((process.env.KINDLING_STT_FORMAT || '').toLowerCase() === 'wav' ? 'wav' : '');

const EXT = { 'audio/webm': 'webm', 'audio/mp4': 'm4a', 'audio/ogg': 'ogg', 'audio/wav': 'wav', 'audio/mpeg': 'mp3' };

export async function transcribe(audio, type) {
  const base = (process.env.KINDLING_STT_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const key = process.env.KINDLING_STT_API_KEY;
  const mime = String(type || 'audio/webm').split(';')[0];
  const form = new FormData();
  form.append('file', new Blob([audio], { type: mime }), `speech.${EXT[mime] || 'webm'}`);
  form.append('model', process.env.KINDLING_STT_MODEL || 'whisper-1');
  form.append('response_format', 'json');
  if (process.env.KINDLING_STT_LANGUAGE) form.append('language', process.env.KINDLING_STT_LANGUAGE);
  let r;
  try {
    r = await fetch(`${base}/audio/transcriptions`, {
      method: 'POST', body: form, signal: AbortSignal.timeout(60_000),
      headers: key ? { authorization: `Bearer ${key}` } : {},
    });
  } catch (err) {
    if (err?.name === 'TimeoutError') throw new ModelError('failed', 'timed out');   // slow, not missing: don't switch the model off
    throw new ModelError('no_model', `can't reach ${base}: ${err?.cause?.code || err?.message}`);
  }
  if (r.status === 429) throw new ModelError('busy');
  if (r.status === 401 || r.status === 403 || r.status === 404) throw new ModelError('no_model', `${r.status} from ${base}`);
  if (!r.ok) throw new ModelError('failed', `${r.status} ${(await r.text()).slice(0, 200)}`);
  const data = await r.json().catch(() => ({}));
  return String(data.text || '').replace(/\[(?:BLANK_AUDIO|SILENCE|MUSIC|NOISE|INAUDIBLE)[^\]]*\]/gi, ' ').replace(/\s+/g, ' ').trim();   // whisper.cpp breaks lines mid-sentence
}
