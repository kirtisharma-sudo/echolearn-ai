export enum AppState {
  DASHBOARD = 'DASHBOARD', // Home
  INPUT = 'INPUT',         // study tool: input step
  PROCESSING = 'PROCESSING',
  RESULT = 'RESULT',
  QUIZ = 'QUIZ',
  CHAT = 'CHAT',           // EchoChat
  SPEAK = 'SPEAK',         // EchoSpeak
  MIND = 'MIND'            // EchoMind
}

export enum StudyMode {
  TUTOR = 'Tutor',
  FRIEND = 'Friend',
  EXAM = 'Exam',
  FUN = 'Fun'
}

export enum StudyFeature {
  EXPLAIN = 'EXPLAIN',
  NOTES = 'NOTES',
  QUIZ = 'QUIZ',
  SOLVER = 'SOLVER',
  ECHOSPEAK = 'ECHOSPEAK',
  FLASHCARDS = 'FLASHCARDS',
  DOUBT_SOLVER = 'DOUBT_SOLVER',
  MOOD_BOOSTER = 'MOOD_BOOSTER'
}

export enum AppLanguage {
  ENGLISH = 'English',
  SPANISH = 'Spanish',
  FRENCH = 'French',
  HINDI = 'Hindi',
  GERMAN = 'German',
  CHINESE = 'Chinese',
  JAPANESE = 'Japanese'
}

// Gamification Types
export interface Badge {
  id: string;
  name: string;
  desc: string;
  icon: string; // Identifier for Lucide icon
  unlocked: boolean;
}

export interface TodoItem {
  id: string;
  text: string;
  completed: boolean;
}

// For Quiz Feature
export interface QuizItem {
  question: string;
  options: string[];
  answer: string; // Correct answer
  hint: string;   // Hint before showing full answer
  explanation: string; // Full explanation
}

// For Flashcard Feature
export interface FlashcardItem {
  front: string; // Question or Term
  back: string;  // Answer or Definition
}

// For EchoSpeak Feature
export interface EchoSpeakData {
  accuracyScore: number;
  transcription: string;
  mistakes: string[];
  feedback: string;
  tutorResponse: string; // Conversational response from the AI Tutor
}

// Unified Response from Gemini
export interface StudyResponse {
  type: StudyFeature;
  markdownContent?: string; // For Explain, Notes, Solver, Doubt Solver, Mood Booster
  quizData?: QuizItem[];    // For Quiz
  flashcardData?: FlashcardItem[]; // For Flashcards
  echoSpeakData?: EchoSpeakData; // For EchoSpeak
  title: string;            // Title of the generated content
  imagePrompt?: string;     // Instructions to generate an image
  imageUri?: string;        // The generated image data URI
}

export interface AudioVisualizerProps {
  stream: MediaStream | null;
  isRecording: boolean;
}
// ---------------------------------------------------------------------------
// EchoChat / EchoSpeak / EchoMind
// ---------------------------------------------------------------------------

/** Language the tutor should use by default. Hinglish = Hindi written in Roman script mixed with English. */
export type TutorLanguage = 'en' | 'hi' | 'hinglish';

export interface StudentProfile {
  name: string;
  classLevel: number;      // 1–12
  subject: string;         // preferred subject (free choice from a list)
  language: TutorLanguage;
  createdAt: number;
}

/** Teaching approaches EchoMind can switch between when a student struggles. */
export type TeachingStrategy =
  | 'analogy'
  | 'real_life'
  | 'visual'
  | 'worked_example'
  | 'step_by_step'
  | 'simpler_words';

export type Verdict = 'correct' | 'partially_correct' | 'incorrect' | 'unclear' | 'none';

/** The AI's structured judgement of a student's answer to an understanding-check question. */
export interface Evaluation {
  verdict: Verdict;
  confidence: number;          // 0–1, how sure the evaluator is
  misconception: string;       // possible misunderstanding (empty if none)
  whatTheyGotRight: string;
}

/** A question the tutor asked to verify understanding, waiting for the student's answer. */
export interface PendingCheck {
  question: string;
  rubric: string;              // what a good answer should contain (hidden from student)
  topic: string;
  strategy: TeachingStrategy;  // strategy that was used for the explanation being checked
  askedAt: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'tutor';
  text: string;
  ts: number;
  via?: 'text' | 'voice';
  topic?: string;
  strategy?: TeachingStrategy;
  evaluation?: Evaluation;     // attached to the tutor message that evaluated the previous answer
  followUp?: string;           // understanding-check question asked in this message
  suggestions?: string[];
  imagePrompt?: string;
  imageUri?: string;           // never persisted (too large)
  error?: boolean;
}

export interface ChatSession {
  messages: ChatMessage[];
  pendingCheck: PendingCheck | null;
  currentTopic: string;
  currentSubject: string;
}

export interface StrategyOutcome {
  tried: number;
  worked: number;
  lastWorked: boolean;
}

export interface ConceptMastery {
  topic: string;               // display name
  subject: string;
  score: number;               // 0–1, updated only from evaluated answers / quiz results
  attempts: number;            // evaluated answers (correct + partial + incorrect)
  correct: number;
  firstSeen: number;
  lastSeen: number;
  misconceptions: string[];    // most recent first, max 5
  strategyOutcomes: Partial<Record<TeachingStrategy, StrategyOutcome>>;
  lastVerdict: Verdict;
  lastStrategy?: TeachingStrategy;
  history: { ts: number; verdict: Verdict; strategy?: TeachingStrategy }[];
}

export type ActivityKind = 'chat' | 'speak' | 'check' | 'quiz' | 'tool';

export interface ActivityEvent {
  id: string;
  ts: number;
  kind: ActivityKind;
  xp: number;
  topic?: string;
  detail?: string;             // e.g. verdict, feature name, "4/5"
}
