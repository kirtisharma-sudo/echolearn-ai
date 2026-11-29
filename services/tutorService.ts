// Network layer for EchoChat / EchoSpeak / EchoMind. Prompt building and validation live in
// learning/tutorPrompt.ts (pure + tested); this file only talks to the backend.
import { ChatMessage, ConceptMastery, PendingCheck, StudentProfile, TeachingStrategy } from '../types';
import { apiGenerate, parseModelJson } from './api';
import { blobToBase64 } from '../utils/audioUtils';
import {
  TRANSCRIBE_INSTRUCTION,
  TRANSCRIBE_SCHEMA,
  TUTOR_SCHEMA,
  Transcription,
  TutorTurn,
  buildTurnText,
  buildTutorSystemPrompt,
  historyToContents,
  normalizeTranscription,
  normalizeTurn,
} from '../learning/tutorPrompt';

export interface TutorTurnRequest {
  profile: StudentProfile;
  history: ChatMessage[];          // messages BEFORE this user turn
  userText: string;
  via: 'text' | 'voice';
  currentTopic: string;
  mastery?: ConceptMastery;
  pendingCheck: PendingCheck | null;
  strategy: TeachingStrategy;
  strugglingStrategy?: TeachingStrategy;
  explicitStruggle?: boolean;
  signal?: AbortSignal;
}

export async function requestTutorTurn(req: TutorTurnRequest): Promise<TutorTurn> {
  const turnText = buildTurnText({
    profile: req.profile,
    via: req.via,
    currentTopic: req.currentTopic,
    mastery: req.mastery,
    pendingCheck: req.pendingCheck,
    strategy: req.strategy,
    strugglingStrategy: req.strugglingStrategy,
    explicitStruggle: req.explicitStruggle,
    userText: req.userText,
  });

  const text = await apiGenerate(
    {
      contents: [...historyToContents(req.history), { role: 'user', parts: [{ text: turnText }] }],
      systemInstruction: buildTutorSystemPrompt(req.profile),
      schema: TUTOR_SCHEMA as unknown as Record<string, unknown>,
      temperature: 0.4,
    },
    req.signal,
  );
  const parsed = parseModelJson<unknown>(text);
  const turn = normalizeTurn(parsed, Boolean(req.pendingCheck) && !req.explicitStruggle, req.currentTopic);
  if (!turn.reply) throw new Error('The tutor sent an empty answer.');
  return turn;
}

/** Speech -> text for EchoSpeak. The student confirms the result before it is sent to the tutor. */
export async function transcribeAudio(blob: Blob, signal?: AbortSignal): Promise<Transcription> {
  const data = await blobToBase64(blob);
  const text = await apiGenerate(
    {
      contents: {
        parts: [
          { inlineData: { mimeType: (blob.type || 'audio/webm').split(';')[0], data } },
          { text: 'Transcribe this recording.' },
        ],
      },
      systemInstruction: TRANSCRIBE_INSTRUCTION,
      schema: TRANSCRIBE_SCHEMA as unknown as Record<string, unknown>,
      temperature: 0,
    },
    signal,
  );
  return normalizeTranscription(parseModelJson<unknown>(text));
}
