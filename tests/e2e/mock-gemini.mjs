// TEST-ONLY stand-in for the Gemini REST API. It lets the E2E suite exercise EchoLearn's plumbing
// (proxy, tutor turns, evaluation handling, voice flow) without a real key. It is NOT part of the product
// and its canned replies are never used by the app itself.
import http from 'node:http';

const cfg = { ttsFail: false, transcribeFail: false, transcript: 'what is a fraction', confidence: 0.92, ttsSeconds: 6 };
const failedOnce = new Set();

function pcmBase64(seconds) {
  const rate = 24000, n = Math.floor(rate * seconds);
  const buf = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 440 * i) / rate) * 3000), i * 2);
  return buf.toString('base64');
}
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

function respond(res, outputs) {
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ id: 'mock-interaction', status: 'completed', outputs }));
}

export function startMock(port) {
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      if (req.url === '/__mock/config' && req.method === 'POST') {
        Object.assign(cfg, JSON.parse(body || '{}'));
        res.writeHead(200); return res.end('{}');
      }
      if (!req.url?.includes('/interactions')) { res.writeHead(404); return res.end('{}'); }
      const json = JSON.parse(body || '{}');
      const model = json.model || '';
      if (model.includes('tts')) {
        if (cfg.ttsFail) { res.writeHead(500, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ error: { code: 500, message: 'tts down', status: 'INTERNAL' } })); }
        return respond(res, [{ type: 'audio', mime_type: 'audio/L16;rate=24000', data: pcmBase64(cfg.ttsSeconds) }]);
      }
      if (model.includes('image')) return respond(res, [{ type: 'image', mime_type: 'image/png', data: PNG }]);

      const contents = Array.isArray(json.input) ? json.input : [{ type: 'text', text: String(json.input || '') }];
      const parts = contents;
      const hasAudio = parts.some((p) => p.type === 'audio' || p.mime_type?.startsWith('audio/'));
      if (hasAudio) {
        if (cfg.transcribeFail) { res.writeHead(500, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ error: { code: 500, message: 'stt down', status: 'INTERNAL' } })); }
        return respond(res, [{ type: 'text', text: JSON.stringify({ transcript: cfg.transcript, language: 'en', confidence: cfg.confidence }) }]);
      }
      const text = parts.map((p) => p.text || '').join('\n');
      const last = contents[contents.length - 1]?.text || text;
      const student = (last.split('[STUDENT MESSAGE]')[1] || last).trim();

      if (student.includes('FAILME') && !failedOnce.has(student)) {
        failedOnce.add(student);
        res.writeHead(400, { 'content-type': 'application/json' });
        return res.end(JSON.stringify({ error: { code: 400, message: 'simulated upstream failure', status: 'INVALID_ARGUMENT' } }));
      }

      const turn = { reply: '', topic: 'Fractions', subject: 'Maths', evaluation: { verdict: 'none', confidence: 0, misconception: '', whatTheyGotRight: '' }, checkQuestion: '', checkRubric: '', suggestions: ['Give me an example'], imagePrompt: 'diagram of a fraction' };
      const strugglingLabel = /STRUGGLING strategy \(use ONLY[^)]*\) \(([^)]+)\)/.exec(last)?.[1];
      const explicit = /did not understand\. Re-explain[^(]*\(([^)]+)\)/.exec(last)?.[1];
      const pending = last.includes('PREVIOUS CHECK QUESTION');
      if (pending) {
        const ok = /CORRECT/.test(student);
        turn.evaluation = ok
          ? { verdict: 'correct', confidence: 0.9, misconception: '', whatTheyGotRight: 'You said it right.' }
          : { verdict: 'incorrect', confidence: 0.85, misconception: 'Thinks a fraction is just the bigger number', whatTheyGotRight: '' };
        turn.reply = ok ? '[mock] Nice, that is right.' : `[mock] Not quite. Re-explained using: ${strugglingLabel || 'default'}.`;
        turn.checkQuestion = 'Mock check: what is 1/2 of 10?';
        turn.checkRubric = 'Answer is 5. Say CORRECT to pass.';
      } else if (explicit) {
        turn.reply = `[mock] Re-explained using: ${explicit}.`;
        turn.checkQuestion = 'Mock check: what is 1/2 of 10?';
        turn.checkRubric = 'Answer is 5.';
      } else {
        turn.reply = `[mock] A fraction is a part of a whole. You asked: ${student.slice(0, 60)}`;
        turn.checkQuestion = 'Mock check: what is 1/2 of 10?';
        turn.checkRubric = 'Answer is 5. Say CORRECT to pass.';
      }
      return respond(res, [{ type: 'text', text: JSON.stringify(turn) }]);
    });
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)));
}
