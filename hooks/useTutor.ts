// The shared tutor session used by BOTH EchoChat (text) and EchoSpeak (voice): same message history,
// same pending check question, same mastery tracking – so the student can switch modes mid-conversation.
import { useCallback, useRef, useState } from 'react';
import { ChatMessage, TutorLanguage } from '../types';
import {
  appendMessage,
  clearChat,
  getState,
  newId,
  recordEvaluation,
  recordStruggle,
  recordTutorTurn,
  touchConcept,
  updateChat,
  useLearning,
} from '../store/learningStore';
import { applyStruggle, applyVerdict, chooseStrategy, newConcept, normalizeTopic } from '../learning/engine';
import { requestTutorTurn } from '../services/tutorService';
import { ApiError, describeError } from '../services/api';
import { generateImage } from '../services/geminiService';

const EXPLAIN_DIFFERENTLY: Record<TutorLanguage, string> = {
  en: "I didn't understand. Please explain it in a different way.",
  hi: 'मुझे समझ नहीं आया। कृपया दूसरे तरीके से समझाइए।',
  hinglish: 'Mujhe samajh nahi aaya. Kisi aur tareeke se samjhao.',
};

interface LastRequest {
  text: string;
  via: 'text' | 'voice';
  explicitStruggle: boolean;
}

export function useTutor() {
  const learning = useLearning();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; code: string } | null>(null);
  const [diagramLoading, setDiagramLoading] = useState<string | null>(null);
  const busyRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const lastRequest = useRef<LastRequest | null>(null);

  const run = useCallback(async (text: string, via: 'text' | 'voice', explicitStruggle: boolean, appendUser: boolean): Promise<ChatMessage | null> => {
    const st0 = getState();
    const profile = st0.profile;
    if (!profile) {
      setError({ message: 'Please set up your profile first.', code: 'NO_PROFILE' });
      return null;
    }
    if (busyRef.current) return null;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    lastRequest.current = { text, via, explicitStruggle };

    const history = appendUser ? st0.chat.messages : st0.chat.messages.slice(0, -1);
    if (appendUser) appendMessage({ id: newId(), role: 'user', text, ts: Date.now(), via });

    try {
      const chat = st0.chat;
      const pending = chat.pendingCheck;
      const topicForStrategy = pending?.topic || chat.currentTopic;
      const mastery = topicForStrategy ? st0.mastery[normalizeTopic(topicForStrategy)] : undefined;
      const subject = chat.currentSubject || profile.subject;

      // ---- EchoMind: decide the teaching strategy(ies) for this turn ----
      let strategy = chooseStrategy(mastery, subject, profile.classLevel).strategy;
      let strugglingStrategy: typeof strategy | undefined;
      if (explicitStruggle) {
        const failed = pending?.strategy ?? mastery?.lastStrategy ?? strategy;
        const base = applyStruggle(mastery ?? newConcept(topicForStrategy || 'topic', subject), failed);
        strugglingStrategy = chooseStrategy(base, subject, profile.classLevel, { forceSwitch: true }).strategy;
        if (topicForStrategy) recordStruggle(topicForStrategy, subject, failed);
      } else if (pending) {
        strategy = pending.strategy;
        const hypothetical = applyVerdict(mastery ?? newConcept(pending.topic, subject), { verdict: 'incorrect', confidence: 1, strategy: pending.strategy });
        strugglingStrategy = chooseStrategy(hypothetical, subject, profile.classLevel).strategy;
      }

      const turn = await requestTutorTurn({
        profile,
        history,
        userText: text,
        via,
        currentTopic: chat.currentTopic,
        mastery,
        pendingCheck: pending,
        strategy,
        strugglingStrategy,
        explicitStruggle,
        signal: ctrl.signal,
      });

      // ---- EchoMind: apply the evaluation (only possible if a check question was pending) ----
      const evaluated = !!pending && !explicitStruggle && turn.evaluation.verdict !== 'none';
      const struggled = evaluated && (turn.evaluation.verdict === 'incorrect' || turn.evaluation.verdict === 'partially_correct');
      const usedStrategy = explicitStruggle ? strugglingStrategy ?? strategy : struggled ? strugglingStrategy ?? strategy : strategy;
      if (evaluated && pending) {
        recordEvaluation({
          topic: pending.topic,
          subject: turn.subject,
          verdict: turn.evaluation.verdict,
          confidence: turn.evaluation.confidence,
          misconception: turn.evaluation.misconception,
          strategy: pending.strategy,
        });
      }
      touchConcept(turn.topic, turn.subject);
      recordTutorTurn(via, turn.topic);

      const tutorMsg: ChatMessage = {
        id: newId(),
        role: 'tutor',
        text: turn.reply,
        ts: Date.now(),
        topic: turn.topic,
        strategy: turn.checkQuestion || struggled || explicitStruggle ? usedStrategy : undefined,
        evaluation: evaluated ? turn.evaluation : undefined,
        followUp: turn.checkQuestion || undefined,
        suggestions: turn.suggestions,
        imagePrompt: turn.imagePrompt || undefined,
      };

      updateChat((c) => ({
        ...c,
        messages: [...c.messages, tutorMsg],
        currentTopic: turn.topic,
        currentSubject: turn.subject,
        pendingCheck: turn.checkQuestion
          ? { question: turn.checkQuestion, rubric: turn.checkRubric, topic: turn.topic, strategy: usedStrategy, askedAt: Date.now() }
          : turn.evaluation.verdict === 'unclear' && pending
            ? pending // garbled answer: the same question stays open
            : null,
      }));
      return tutorMsg;
    } catch (e) {
      if (!(e instanceof ApiError && e.code === 'ABORTED')) {
        setError({ message: describeError(e), code: e instanceof ApiError ? e.code : 'UNKNOWN' });
      }
      return null;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, []);

  const send = useCallback((text: string, opts: { via?: 'text' | 'voice' } = {}) => {
    const clean = text.trim();
    if (!clean) return Promise.resolve(null);
    return run(clean, opts.via ?? 'text', false, true);
  }, [run]);

  /** Re-run the last turn (after a network / AI error) without duplicating the student's message. */
  const retry = useCallback(() => {
    const last = lastRequest.current;
    if (!last) return Promise.resolve(null);
    return run(last.text, last.via, last.explicitStruggle, false);
  }, [run]);

  const explainDifferently = useCallback((via: 'text' | 'voice' = 'text') => {
    const lang = getState().profile?.language ?? 'en';
    return run(EXPLAIN_DIFFERENTLY[lang], via, true, true);
  }, [run]);

  /** Start (or restart) work on a specific concept – used by EchoMind's "Practise this". */
  const startTopic = useCallback((topic: string, via: 'text' | 'voice' = 'text') => {
    updateChat((c) => ({ ...c, pendingCheck: null, currentTopic: topic }));
    const lang = getState().profile?.language ?? 'en';
    const msg =
      lang === 'hi' ? `चलिए "${topic}" को फिर से समझते हैं।`
      : lang === 'hinglish' ? `Chalo "${topic}" ko dobara samajhte hain.`
      : `Let's go over "${topic}" again.`;
    return run(msg, via, false, true);
  }, [run]);

  const newConversation = useCallback(() => {
    abortRef.current?.abort();
    clearChat();
    setError(null);
  }, []);

  const cancel = useCallback(() => abortRef.current?.abort(), []);

  const makeDiagram = useCallback(async (messageId: string) => {
    const msg = getState().chat.messages.find((m) => m.id === messageId);
    if (!msg?.imagePrompt || diagramLoading) return;
    setDiagramLoading(messageId);
    try {
      const uri = await generateImage(msg.imagePrompt);
      updateChat((c) => ({ ...c, messages: c.messages.map((m) => (m.id === messageId ? { ...m, imageUri: uri } : m)) }));
    } catch (e) {
      setError({ message: describeError(e), code: e instanceof ApiError ? e.code : 'UNKNOWN' });
    } finally {
      setDiagramLoading(null);
    }
  }, [diagramLoading]);

  return {
    messages: learning.chat.messages,
    pendingCheck: learning.chat.pendingCheck,
    currentTopic: learning.chat.currentTopic,
    busy,
    error,
    clearError: () => setError(null),
    canRetry: !!error && !!lastRequest.current && error.code !== 'NO_PROFILE' && error.code !== 'AI_NOT_CONFIGURED',
    diagramLoading,
    send,
    retry,
    explainDifferently,
    startTopic,
    newConversation,
    cancel,
    makeDiagram,
  };
}

export type TutorApi = ReturnType<typeof useTutor>;
