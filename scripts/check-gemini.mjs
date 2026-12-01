// Quick self-test for your Gemini setup:  npm run check:gemini
// Sends one tiny request to each configured model and reports PASS/FAIL, so you
// find out about a wrong key or model name in seconds instead of mid-demo.
import { GoogleGenAI } from '@google/genai';
import { config } from '../server/config.mjs';

if (!config.apiKey) {
  console.log('GEMINI_API_KEY is not set (or is still the placeholder). Copy .env.example to .env and add your key.');
  process.exit(2);
}

const ai = new GoogleGenAI({
  apiKey: config.apiKey,
  httpOptions: {
    ...(config.baseUrl ? { baseUrl: config.baseUrl } : {}),
    apiVersion: config.apiVersion,
  },
});

const safe = (m) => String(m).split(config.apiKey).join('[redacted]').slice(0, 200);
// `npm run check:gemini -- --list` prints the model IDs your key can actually use (handy if a name is rejected).
if (process.argv.includes('--list')) {
  const names = [];
  for await (const m of await ai.models.list()) names.push(`${m.name?.replace(/^models\//, '')}  [${(m.supportedActions || []).join(', ')}]`);
  console.log(names.sort().join('\n') || 'No models returned.');
  process.exit(0);
}

let failed = 0;

async function check(label, model, fn) {
  const started = Date.now();
  try {
    const detail = await fn();
    console.log(`PASS  ${label.padEnd(6)} ${model}  (${Date.now() - started} ms)${detail ? '  ' + detail : ''}`);
  } catch (err) {
    failed++;
    console.log(`FAIL  ${label.padEnd(6)} ${model}  -> ${safe(err?.message)}`);
  }
}

await check('text', config.models.text, async () => {
  const r = await ai.interactions.create({ model: config.models.text, input: 'Reply with the single word: ok' });
  const text = r.outputs?.find((output) => output.type === 'text')?.text || '';
  return `reply="${text.trim().slice(0, 40)}"`;
});

await check('json', config.models.text, async () => {
  const r = await ai.interactions.create({
    model: config.models.text,
    input: 'Return {"ok": true}',
    response_format: { type: 'text', mime_type: 'application/json', schema: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] } },
  });
  const text = r.outputs?.find((output) => output.type === 'text')?.text || '';
  JSON.parse(text);
});

await check('tts', config.models.tts, async () => {
  const r = await ai.interactions.create({
    model: config.models.tts,
    input: 'Hello. नमस्ते.',
    response_modalities: ['audio'],
    generation_config: { speech_config: [{ voice: config.ttsVoice }] },
  });
  const part = r.outputs?.find((output) => output.type === 'audio' && output.data);
  if (!part) throw new Error('no audio returned');
  return part.mime_type || 'audio/wav';
});

await check('image', config.models.image, async () => {
  const r = await ai.interactions.create({
    model: config.models.image,
    input: 'A simple blue circle on white',
    response_modalities: ['image'],
    generation_config: { image_config: { aspect_ratio: '4:3' } },
  });
  const part = r.outputs?.find((output) => output.type === 'image' && output.data);
  if (!part) throw new Error('no image returned');
});

console.log(failed ? `\n${failed} check(s) failed. Fix GEMINI_*_MODEL values in .env, or check key/quota.` : '\nAll checks passed.');
process.exit(failed ? 1 : 0);
