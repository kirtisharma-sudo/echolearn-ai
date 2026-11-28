// Newer Gemini TTS models may return a WAV file (RIFF header) where older preview models returned
// headerless 16-bit PCM. The browser player expects raw PCM, so normalise here.

/** @param {string} base64 @param {string} mimeType */
export function normalizeTtsAudio(base64, mimeType = '') {
  const fromMime = /rate=(\d+)/i.exec(mimeType);
  let sampleRate = fromMime ? Number(fromMime[1]) : 24000;
  const buf = Buffer.from(base64, 'base64');
  const isWav = buf.length > 44 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WAVE';
  if (!isWav) return { audio: base64, sampleRate };

  let offset = 12;
  let dataStart = -1;
  let dataLen = 0;
  while (offset + 8 <= buf.length) {
    const id = buf.toString('ascii', offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    if (id === 'fmt ' && offset + 16 <= buf.length) sampleRate = buf.readUInt32LE(offset + 12);
    if (id === 'data') {
      dataStart = offset + 8;
      // streaming encoders may write 0 / 0xFFFFFFFF as the length: use everything that follows
      dataLen = size === 0 || size === 0xffffffff || dataStart + size > buf.length ? buf.length - dataStart : size;
      break;
    }
    offset += 8 + size + (size % 2);
  }
  if (dataStart < 0) return { audio: base64, sampleRate };
  return { audio: buf.subarray(dataStart, dataStart + dataLen).toString('base64'), sampleRate };
}
