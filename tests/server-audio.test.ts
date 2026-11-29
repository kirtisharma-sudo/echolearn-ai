import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeTtsAudio } from '../server/audio.mjs';

const pcm = Buffer.from([1, 0, 2, 0, 3, 0, 4, 0]);
function wav(rate: number, dataSize = pcm.length) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(dataSize, 40);
  return Buffer.concat([h, pcm]);
}

test('raw PCM passes through unchanged and takes the rate from the mime type', () => {
  const b64 = pcm.toString('base64');
  assert.deepEqual(normalizeTtsAudio(b64, 'audio/L16;codec=pcm;rate=16000'), { audio: b64, sampleRate: 16000 });
  assert.equal(normalizeTtsAudio(b64, '').sampleRate, 24000);
});

test('a WAV file is reduced to its PCM payload and its sample rate', () => {
  const out = normalizeTtsAudio(wav(24000).toString('base64'), 'audio/wav');
  assert.equal(Buffer.from(out.audio, 'base64').equals(pcm), true);
  assert.equal(out.sampleRate, 24000);
});

test('streaming-style WAV with an unknown data length still works', () => {
  const out = normalizeTtsAudio(wav(22050, 0xffffffff).toString('base64'), 'audio/wav');
  assert.equal(Buffer.from(out.audio, 'base64').equals(pcm), true);
  assert.equal(out.sampleRate, 22050);
});
