import { useCallback, useEffect, useRef, useState } from "react";

// Dictation: speech to text with the browser's own speech recognition (the
// Web Speech API). Chrome and Edge (desktop and Android) and Safari (Mac,
// iPhone, iPad) have it; Firefox doesn't, so there's no mic there. Chrome
// sends the audio to Google to recognise, so it needs a connection.

interface Alternative {
  transcript: string;
}
interface Result {
  readonly isFinal: boolean;
  readonly length: number;
  [i: number]: Alternative;
}
interface ResultEvent {
  readonly results: { readonly length: number; [i: number]: Result };
}
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: ResultEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionCtor = new () => Recognition;

function recognitionCtor(): RecognitionCtor | undefined {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

// dictationError says why dictation stopped, or nothing when it simply
// ended (silence, or stopped by hand).
export function dictationError(code: string): string | null {
  switch (code) {
    case "not-allowed":
    case "service-not-allowed":
      return "The microphone is blocked for this site. Allow it in the browser's site settings to dictate.";
    case "audio-capture":
      return "No microphone was found.";
    case "network":
      return "Dictation needs a connection in this browser.";
    case "language-not-supported":
      return "Dictation doesn't support this device's language.";
    default:
      return null;
  }
}

// joinHeard joins what was heard into one run of words.
export function joinHeard(parts: string[]): string {
  return parts
    .map((p) => p.trim())
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ");
}

// Android's Chrome repeats itself in continuous mode, so there each
// utterance is its own session, started again until stopped.
const isAndroid = () => typeof navigator !== "undefined" && /android/i.test(navigator.userAgent);

// How many sessions in a row may end hearing nothing before dictation stops.
const QUIET_SESSIONS = 2;

export interface DictationHandlers {
  // Called once at the start; returns where the words go.
  begin: () => ((text: string) => void) | null;
  onError: (message: string) => void;
}

export function useDictation({ begin, onError }: DictationHandlers) {
  const [supported] = useState(() => !!recognitionCtor());
  const [listening, setListening] = useState(false);
  const session = useRef<{ rec: Recognition; wanted: boolean } | null>(null);
  const latest = useRef({ begin, onError });
  useEffect(() => {
    latest.current = { begin, onError };
  });

  const stop = useCallback(() => {
    const s = session.current;
    if (!s) return;
    s.wanted = false;
    s.rec.stop();
  }, []);

  const start = useCallback(() => {
    const Ctor = recognitionCtor();
    if (!Ctor || session.current) return;
    const put = latest.current.begin();
    if (!put) return;
    const android = isAndroid();
    // Words from sessions already ended (Android), then the current one's.
    const kept: string[] = [];
    let quiet = 0;
    const run = () => {
      const rec = new Ctor();
      rec.lang = navigator.language || "en-US";
      rec.continuous = !android;
      rec.interimResults = true;
      let heard: string[] = [];
      let failed = false;
      rec.onresult = (e) => {
        heard = [];
        for (let i = 0; i < e.results.length; i++) heard.push(e.results[i][0]?.transcript ?? "");
        put(joinHeard([...kept, ...heard]));
      };
      rec.onerror = (e) => {
        failed = true;
        const message = dictationError(e.error);
        if (message) latest.current.onError(message);
      };
      rec.onend = () => {
        const s = session.current;
        const said = joinHeard(heard);
        if (said) kept.push(said);
        quiet = said ? 0 : quiet + 1;
        if (s && s.rec === rec && s.wanted && !failed && quiet < QUIET_SESSIONS) {
          try {
            run();
            return;
          } catch {
            // fall through: stopped
          }
        }
        if (session.current?.rec === rec) session.current = null;
        setListening(false);
      };
      session.current = { rec, wanted: session.current?.wanted ?? true };
      rec.start();
    };
    try {
      run();
      setListening(true);
    } catch {
      session.current = null;
      latest.current.onError("Dictation couldn't start.");
    }
  }, []);

  // Leaving the page stops listening.
  useEffect(
    () => () => {
      const s = session.current;
      session.current = null;
      s?.rec.abort();
    },
    [],
  );

  return { supported, listening, start, stop };
}
