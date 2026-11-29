import { StudyResponse, StudyFeature, StudyMode, AppLanguage, StudentProfile } from '../types';
import { blobToBase64 } from '../utils/audioUtils';
import { apiGenerate, apiImage, apiTTS, parseModelJson } from './api';

// NOTE: all Gemini calls now go through the EchoLearn backend (see /server).
// Schemas use plain string type names ("OBJECT", "STRING", ...) which are identical to the
// SDK's `Type` enum values, so the browser bundle no longer needs the Gemini SDK or any key.
type Schema = Record<string, unknown>;
const T = { OBJECT: 'OBJECT', STRING: 'STRING', ARRAY: 'ARRAY', NUMBER: 'NUMBER', BOOLEAN: 'BOOLEAN' } as const;

// Schema for Quiz Mode
const quizSchema: Schema = {
  type: T.OBJECT,
  properties: {
    title: { type: T.STRING },
    type: { type: T.STRING, enum: [StudyFeature.QUIZ] },
    quizData: {
      type: T.ARRAY,
      items: {
        type: T.OBJECT,
        properties: {
          question: { type: T.STRING },
          options: { type: T.ARRAY, items: { type: T.STRING } },
          answer: { type: T.STRING },
          hint: { type: T.STRING },
          explanation: { type: T.STRING }
        },
        required: ["question", "options", "answer", "hint", "explanation"]
      }
    }
  },
  required: ["title", "type", "quizData"]
};

// Schema for Flashcards
const flashcardSchema: Schema = {
  type: T.OBJECT,
  properties: {
    title: { type: T.STRING },
    type: { type: T.STRING, enum: [StudyFeature.FLASHCARDS] },
    flashcardData: {
      type: T.ARRAY,
      items: {
        type: T.OBJECT,
        properties: {
          front: { type: T.STRING, description: "The term, question, or concept on the front" },
          back: { type: T.STRING, description: "The definition, answer, or explanation on the back" }
        },
        required: ["front", "back"]
      }
    }
  },
  required: ["title", "type", "flashcardData"]
};

// Schema for the (original) oral-answer evaluator
const echoSpeakSchema: Schema = {
  type: T.OBJECT,
  properties: {
    title: { type: T.STRING },
    type: { type: T.STRING, enum: [StudyFeature.ECHOSPEAK] },
    echoSpeakData: {
      type: T.OBJECT,
      properties: {
        accuracyScore: { type: T.NUMBER, description: "0-100 score of accuracy" },
        transcription: { type: T.STRING, description: "What the user said/typed" },
        mistakes: { type: T.ARRAY, items: { type: T.STRING }, description: "List of factual errors or missing key points" },
        feedback: { type: T.STRING, description: "Markdown formatted feedback including corrections and tips" },
        tutorResponse: { type: T.STRING, description: "A conversational, encouraging response from the AI Tutor. Respond directly to the user's content." }
      },
      required: ["accuracyScore", "transcription", "mistakes", "feedback", "tutorResponse"]
    },
    imagePrompt: { type: T.STRING, description: "Description of an image that would help the user improve (e.g., mouth shape for pronunciation, or a diagram of the concept)." }
  },
  required: ["title", "type", "echoSpeakData"]
};

// Schema for Text Content (Explain, Notes, Solver, Doubt Solver, Mood Booster)
const contentSchema: Schema = {
  type: T.OBJECT,
  properties: {
    title: { type: T.STRING },
    type: { type: T.STRING, enum: [StudyFeature.EXPLAIN, StudyFeature.NOTES, StudyFeature.SOLVER, StudyFeature.DOUBT_SOLVER, StudyFeature.MOOD_BOOSTER] },
    markdownContent: { type: T.STRING, description: "The formatted content using Markdown (headers, bullets, bold, math symbols)." },
    imagePrompt: { type: T.STRING, description: "A detailed prompt to generate an educational illustration/diagram for this content. Leave empty if not needed." }
  },
  required: ["title", "type", "markdownContent"]
};

/**
 * Text-to-speech through the backend. Resolves to base64 raw 16-bit PCM audio
 * (24 kHz mono unless `sampleRate` says otherwise), as before.
 */
export const generateTTSWithMeta = async (text: string, signal?: AbortSignal) => {
  // Basic cleanup of markdown for better speech
  const cleanText = text.replace(/[#*`]/g, '');
  return apiTTS(cleanText, signal);
};

export const generateTTS = async (text: string): Promise<string> => {
  const { audio } = await generateTTSWithMeta(text);
  return audio;
};

/** Generate an educational illustration; returns a data URI. */
export const generateImage = (prompt: string, signal?: AbortSignal) => apiImage(prompt, signal);

export const generateStudyHelp = async (
  feature: StudyFeature,
  mode: StudyMode,
  language: AppLanguage,
  inputText: string,
  audioBlob?: Blob,
  studyTimeMinutes: number = 0,
  profile?: StudentProfile | null
): Promise<StudyResponse> => {

  let base64Audio = null;
  if (audioBlob) {
    base64Audio = await blobToBase64(audioBlob);
  }

  const systemInstruction = `
    You are EchoLearn, a premium Multimodal AI Tutor.
    Current Mode: ${mode.toUpperCase()}.
    Default Target Language: ${language}.

    ${profile ? `STUDENT: Class ${profile.classLevel} (Indian school student), favourite subject ${profile.subject}. Pitch vocabulary and examples for this class. Preferred reply language: ${profile.language === 'hi' ? 'Hindi (Devanagari)' : profile.language === 'hinglish' ? 'Hinglish (Hindi written in Roman letters, mixed with simple English)' : 'English'}.` : ''}

    🌍 **LANGUAGE RULE (CRITICAL)**:
    Detect the language of the user's input and answer in that language.
    - Hindi input -> answer in Hindi (Devanagari). Hinglish (Roman-script Hindi) input -> answer in Hinglish.
    - English input -> answer in English, unless the student's preferred reply language above says otherwise.
    - For any other language, answer in that language as well as you can.
    - Use the 'Default Target Language' (${language}) only if the input language is ambiguous or the user asks to learn that language.
    - NEVER reply in English if the user writes in another language (unless they ask for a translation).

    📌 STYLE & TONE:
    - Simple, student-friendly language.
    - Use EMOJIS frequently 🌟✨ to keep it engaging.
    - Be supportive and motivating.

    📌 MULTIMODALITY (Images & Sound):
    - You can provide text, ask for images (via imagePrompt), and your text will be spoken (TTS).
    - **IMAGERY**: If a concept is visual (e.g., "Photosynthesis", "Geometry", "Geography"), ALWAYS provide a descriptive 'imagePrompt' so we can generate an image for the user.

    📌 FEATURE INSTRUCTIONS:

    For 'ECHOSPEAK' (AI Oral Coach & Tutor):
    - Role: You are a friendly voice tutor.
    - Task: Listen/Read the user's input.
    - Output:
      1. Transcription.
      2. Accuracy Score (0-100).
      3. Mistakes (Grammar, Pronunciation, Clarity).
      4. **tutorResponse**: This is CRITICAL. Write a natural, spoken-style response as if you are talking back to the user.
         - If they said "Hola", say "¡Hola! ¿Cómo estás hoy?".
         - If they explained a concept wrong, say "Close! But actually...".
         - Keep this conversational and encouraging. Use EMOJIS.
      5. imagePrompt: If a visual aid helps (e.g., "Diagram of mouth position for 'th' sound" or "Chart of verb tenses"), describe it.

    For 'MOOD_BOOSTER':
    - Context: Studied for ${studyTimeMinutes} mins.
    - Structure: Motivation -> Break Idea -> Fun Fact -> Micro-Lesson.
    - Tone: Super fun & energetic.

    For 'EXPLAIN' / 'SOLVER' / 'DOUBT_SOLVER':
    - Structure: Summary, Key Points (bullets), Detailed Explanation, Example, Quick Revision.
    - If math/science, ALWAYS try to generate an 'imagePrompt' for a diagram.

    For 'NOTES' / 'FLASHCARDS' / 'QUIZ':
    - Strict formatting as per schema.
    - Use simple language.
  `;

  let prompt = "";
  let schema = contentSchema;

  switch (feature) {
    case StudyFeature.EXPLAIN:
      prompt = `Explain: "${inputText}". Simple language, emojis. Image prompt if visual.`;
      break;
    case StudyFeature.NOTES:
      prompt = `Create notes for: "${inputText}". Bullets. Simple language.`;
      break;
    case StudyFeature.SOLVER:
      prompt = `Solve: "${inputText}". Step-by-step. Image prompt if geometry/physics.`;
      break;
    case StudyFeature.DOUBT_SOLVER:
      prompt = `Resolve doubt: "${inputText}". Clear answer.`;
      break;
    case StudyFeature.MOOD_BOOSTER:
      prompt = `User studied ${studyTimeMinutes} mins. Input: "${inputText}". Motivation, Break, Fact, Micro-lesson.`;
      break;
    case StudyFeature.QUIZ:
      prompt = `Quiz on: "${inputText}". 5 MCQs. increasing difficulty.`;
      schema = quizSchema;
      break;
    case StudyFeature.FLASHCARDS:
      prompt = `Flashcards for: "${inputText}".`;
      schema = flashcardSchema;
      break;
    case StudyFeature.ECHOSPEAK:
      prompt = `Act as AI Tutor. Analyze user input: "${inputText}" (or audio). Provide accuracy, mistakes, feedback, and a conversational 'tutorResponse'. Include imagePrompt if helpful.`;
      schema = echoSpeakSchema;
      break;
  }

  const parts: any[] = [{ text: prompt }];

  if (base64Audio) {
    parts.unshift({
      inlineData: {
        mimeType: (audioBlob?.type || "audio/webm").split(';')[0],
        data: base64Audio,
      },
    });
    parts.push({ text: "The user input is audio. Transcribe it, detect the language, and then perform the requested task in that language." });
  }

  const text = await apiGenerate({
    contents: { parts },
    systemInstruction,
    schema,
    temperature: feature === StudyFeature.MOOD_BOOSTER ? 1.0 : (mode === StudyMode.FUN ? 0.8 : 0.3),
  });

  const parsedResponse = parseModelJson<StudyResponse>(text);

  // Check if image generation is needed (failure is non-fatal, as before)
  if (parsedResponse.imagePrompt) {
    try {
      parsedResponse.imageUri = await generateImage(parsedResponse.imagePrompt);
    } catch (imageError) {
      console.error("Image generation failed:", imageError);
    }
  }

  return parsedResponse;
};
