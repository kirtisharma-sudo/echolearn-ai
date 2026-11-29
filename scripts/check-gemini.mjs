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
  ...(config.baseUrl ? { httpOptions: { baseUrl: config.baseUrl } } : {}),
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
  const r = await ai.models.generateContent({ model: config.models.text, contents: 'Reply with the single word: ok' });
  return `reply="${(r.text || '').trim().slice(0, 40)}"`;
});

await check('json', config.models.text, async () => {
  const r = await ai.models.generateContent({
    model: config.models.text,
    contents: 'Return {"ok": true}',
    config: {
      responseMimeType: 'application/json',
      responseSchema: { type: 'OBJECT', properties: { ok: { type: 'BOOLEAN' } }, required: ['ok'] },
    },
  });
  JSON.parse(r.text);
});

await check('tts', config.models.tts, async () => {
  const r = await ai.models.generateContent({
    model: config.models.tts,
    contents: [{ parts: [{ text: 'Hello. नमस्ते.' }] }],
    config: {
      responseModalities: ['AUDIO'],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: config.ttsVoice } } },
    },
  });
  const part = r.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
  if (!part) throw new Error('no audio returned');
  return part.inlineData.mimeType;
});

await check('image', config.models.image, async () => {
  const r = await ai.models.generateContent({
    model: config.models.image,
    contents: { parts: [{ text: 'A simple blue circle on white' }] },
  });
  const part = r.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
  if (!part) throw new Error('no image returned');
});

console.log(failed ? `\n${failed} check(s) failed. Fix GEMINI_*_MODEL values in .env, or check key/quota.` : '\nAll checks passed.');
process.exit(failed ? 1 : 0);
