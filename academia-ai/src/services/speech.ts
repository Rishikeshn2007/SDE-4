// Web Speech API wrappers. Browsers and Electron builds differ in support,
// so every function reports unsupported cases instead of throwing.

export interface Recognizer {
  start: () => void;
  stop: () => void;
}

interface RecognitionCallbacks {
  onInterim: (text: string) => void;
  onFinal: (text: string) => void;
  onEnd: () => void;
  onError: (error: string) => void;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const RecognitionCtor: any =
  (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition ?? null;

export const canRecognize = window.academia?.transcribe
  ? typeof navigator.mediaDevices?.getUserMedia === 'function' && typeof MediaRecorder === 'function'
  : RecognitionCtor !== null;
export const canSynthesize = Boolean(window.academia?.synthesize) || 'speechSynthesis' in window;

export function createRecognizer(lang: string, cb: RecognitionCallbacks): Recognizer | null {
  if (window.academia?.transcribe && canRecognize) return createDesktopRecognizer(lang, cb);
  if (!RecognitionCtor) return null;

  const rec = new RecognitionCtor();
  rec.lang = lang;
  rec.interimResults = true;
  rec.continuous = false;

  let finalText = '';
  rec.onresult = (event: any) => {
    let interimText = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const transcript: string = event.results[i][0].transcript;
      if (event.results[i].isFinal) finalText += transcript;
      else interimText += transcript;
    }
    cb.onInterim(interimText);
    cb.onFinal((finalText + interimText).trim());
  };
  rec.onerror = (event: any) => {
    if (event.error !== 'aborted' && event.error !== 'no-speech') cb.onError(String(event.error));
  };
  rec.onend = () => cb.onEnd();

  return {
    start: () => rec.start(),
    stop: () => rec.stop()
  };
}

function createDesktopRecognizer(lang: string, cb: RecognitionCallbacks): Recognizer {
  let recorder: MediaRecorder | undefined;
  let stopped = false;
  const stop = () => {
    stopped = true;
    if (recorder?.state === 'recording') recorder.stop();
  };
  async function record() {
    let stream: MediaStream | undefined;
    let timer: number | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (stopped) return;
      const mic = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 64000 });
      recorder = mic;
      const chunks: Blob[] = [];
      const clip = await new Promise<Blob>((resolve, reject) => {
        mic.ondataavailable = (event) => chunks.push(event.data);
        mic.onerror = () => reject(new Error('Recording failed.'));
        mic.onstop = () => resolve(new Blob(chunks));
        mic.start();
        cb.onInterim('Listening… Click the mic again to finish.');
        timer = window.setTimeout(stop, 60000);
      });
      stream.getTracks().forEach(track => track.stop());
      if (!clip.size) return;
      cb.onInterim('Transcribing…');
      const bytes = new Uint8Array(await clip.arrayBuffer());
      const text = await window.academia!.transcribe(bytes, lang.split('-')[0]);
      if (text) cb.onFinal(text);
      else cb.onError('No speech detected.');
    } catch (error) {
      cb.onError(error instanceof Error ? error.message : 'Local recording failed.');
    } finally {
      window.clearTimeout(timer);
      stream?.getTracks().forEach(track => track.stop());
      cb.onEnd();
    }
  }
  return { start: () => { void record(); }, stop };
}

function pickVoice(lang: string): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices();
  const base = lang.slice(0, 2).toLowerCase();
  return (
    voices.find((v) => v.lang.toLowerCase() === lang.toLowerCase()) ??
    voices.find((v) => v.lang.toLowerCase().startsWith(base)) ??
    null
  );
}

let generation = 0;
let releaseAudio: (() => void) | undefined;

async function speakWithPiper(text: string, request: number): Promise<void> {
  // The backend accepts up to 300 Unicode characters per synthesis call.
  let remaining = text.trim();
  while (remaining && request === generation) {
    const head = remaining.match(/^.{1,300}/su)![0];
    const chunk = head.length === remaining.length ? head :
      (head.match(/^[\s\S]*[.!?]\s/u) ?? head.match(/^[\s\S]*\s/u))?.[0] || head;
    remaining = remaining.slice(chunk.length).trimStart();
    const wav = await window.academia!.synthesize(chunk);
    if (request !== generation) return;
    const url = URL.createObjectURL(new Blob([new Uint8Array(wav)], { type: 'audio/wav' }));
    try {
      const audio = new Audio(url);
      await new Promise<void>((resolve, reject) => {
        releaseAudio = () => { audio.pause(); resolve(); };
        audio.onended = () => resolve();
        audio.onerror = () => reject(new Error('Speech playback failed.'));
        audio.play().catch(reject);
      });
    } finally {
      if (request === generation) releaseAudio = undefined;
      URL.revokeObjectURL(url);
    }
  }
}

export function speak(text: string, lang: string, onError: (message: string) => void): void {
  if (!canSynthesize || !text.trim()) return;
  stopSpeaking();
  if (window.academia?.synthesize) {
    const request = generation;
    void speakWithPiper(text, request).catch(() => {
      if (request === generation) onError('Speech failed. Check the Piper voice and audio output.');
    });
    return;
  }
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = lang;
  const voice = pickVoice(lang);
  if (voice) utterance.voice = voice;
  window.speechSynthesis.speak(utterance);
}

export function stopSpeaking(): void {
  generation++;
  releaseAudio?.();
  releaseAudio = undefined;
  if (window.academia?.stopSpeech) window.academia.stopSpeech();
  else window.speechSynthesis?.cancel();
}
