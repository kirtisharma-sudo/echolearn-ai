export const blobToBase64 = (blob: Blob): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result as string;
      // Remove the data URL prefix (e.g., "data:audio/wav;base64,")
      const base64 = result.split(',')[1];
      resolve(base64);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
};

/**
 * Best audio container this browser can record. Chrome/Edge/Firefox -> webm/ogg, Safari -> mp4.
 * Returns undefined if the browser cannot record at all (or cannot tell).
 */
export const pickRecorderMime = (): string | undefined => {
  if (typeof MediaRecorder === 'undefined') return undefined;
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
  return candidates.find((t) => {
    try {
      return MediaRecorder.isTypeSupported(t);
    } catch {
      return false;
    }
  });
};

// --- TTS Audio Decoding Utilities ---

function decodeBase64(base64: string) {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

async function decodeRawPCM(
  data: Uint8Array,
  ctx: AudioContext,
  sampleRate: number = 24000,
  numChannels: number = 1,
): Promise<AudioBuffer> {
  // 16-bit samples: drop a trailing odd byte, and copy so the Int16Array is always aligned.
  const evenLength = data.byteLength - (data.byteLength % 2);
  const dataInt16 = new Int16Array(data.slice(0, evenLength).buffer);
  const frameCount = Math.floor(dataInt16.length / numChannels);
  if (frameCount === 0) throw new Error('Empty audio');
  const buffer = ctx.createBuffer(numChannels, frameCount, sampleRate);

  for (let channel = 0; channel < numChannels; channel++) {
    const channelData = buffer.getChannelData(channel);
    for (let i = 0; i < frameCount; i++) {
      channelData[i] = dataInt16[i * numChannels + channel] / 32768.0;
    }
  }
  return buffer;
}

// One shared AudioContext. Browsers (especially Safari/iOS) only allow audio to start after a user
// gesture, so call unlockAudio() directly inside the click/tap handler that will lead to playback.
let sharedContext: AudioContext | null = null;
let currentSource: AudioBufferSourceNode | null = null;

const getContext = (): AudioContext => {
  if (!sharedContext || sharedContext.state === 'closed') {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    sharedContext = new AudioContextClass();
  }
  return sharedContext;
};

export const unlockAudio = async () => {
  try {
    const ctx = getContext();
    if (ctx.state === 'suspended') await ctx.resume();
  } catch {
    /* ignore – playback will try again */
  }
};

export const stopAudio = () => {
  if (currentSource) {
    const source = currentSource;
    currentSource = null;
    try {
      source.stop();
    } catch (e) {
      // Ignore errors if already stopped
    }
  }
};

export const playRawAudio = async (base64String: string, onEnded?: () => void, sampleRate: number = 24000) => {
  // Stop any currently playing audio
  stopAudio();

  try {
    const ctx = getContext();
    if (ctx.state === 'suspended') await ctx.resume();

    const bytes = decodeBase64(base64String);
    const audioBuffer = await decodeRawPCM(bytes, ctx, sampleRate);

    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(ctx.destination);

    source.onended = () => {
      if (currentSource === source) currentSource = null;
      if (onEnded) onEnded();
    };

    currentSource = source;
    source.start(0);
  } catch (error) {
    console.error("Error playing audio:", error);
    if (onEnded) onEnded(); // Ensure state resets even on error
  }
};
