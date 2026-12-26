import { useEffect, useRef, useState } from "react";

// The DOM library types speech result events but not the recognition engine.
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: () => void;
  onresult: (event: SpeechRecognitionEvent) => void;
  onerror: (event: SpeechRecognitionErrorEvent) => void;
  onnomatch: () => void;
  onend: () => void;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

type Field = "title" | "description";
type Phase = "starting" | "listening" | "finishing";
type Session = { stop: () => void; cancel: (closing?: boolean) => void };

const noSpeech = "No speech detected. Try again or type your text.";
const micAccess = "Microphone access is blocked. Allow it in your browser settings or type instead.";
const unavailable = "Voice input could not start. Try again or type your text.";
const messages = new Map<string, string>([
  ["no-speech", noSpeech],
  ["not-allowed", micAccess],
  ["service-not-allowed", "Your browser blocked speech recognition. You can still type."],
  ["network", "The speech service is offline. Check your connection or type instead."],
  ["audio-capture", "No microphone is available. Check your microphone or type instead."],
  ["language-not-supported", "Choose another voice language or type your text."],
  ["aborted", "Dictation stopped. You can continue typing or try again."],
]);

function append(text: string, phrase: string) {
  if (!phrase) return text;
  const space = text && !/\s$/.test(text) && !/^[.,!?;:।]/.test(phrase);
  return text + (space ? " " : "") + phrase;
}

function speechEngine() {
  const browser = window as SpeechWindow;
  return browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
}

export function supportsDictation() {
  return window.isSecureContext && typeof speechEngine() === "function";
}

export default function useDictation() {
  const Engine = speechEngine();
  const supported = supportsDictation();
  const current = useRef<Session | null>(null);
  const [active, setActive] = useState<{ field: Field; phase: Phase } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    function hide() {
      if (document.hidden) current.current?.cancel();
    }
    const leave = () => current.current?.cancel();
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", leave);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", leave);
      current.current?.cancel(true);
    };
  }, []);

  function start(
    field: Field,
    language: string,
    initial: string,
    limit: number,
    update: (value: string) => void,
  ) {
    if (!supported || !Engine || current.current) return;
    const full = "Character limit reached. Review the text before continuing.";
    if (initial.length >= limit) return setError(full);
    setError("");
    let engine: Recognition;
    let confirmed = initial;
    let timer: number;
    let finishing = false;

    function finish(message = "", abort = false, closing = false) {
      if (current.current !== session) return;
      // Invalidate callbacks first, including an end event fired by abort().
      current.current = null;
      window.clearTimeout(timer);
      if (abort) {
        try {
          engine.abort();
        } catch {
          // Some browsers already discard the session on an error.
        }
      }
      if (!closing) {
        update(confirmed);
        setActive(null);
        setError(message);
      }
    }

    const session: Session = {
      cancel: (closing) => finish("", true, closing),
      stop() {
        if (finishing) return;
        finishing = true;
        setActive({ field, phase: "finishing" });
        window.clearTimeout(timer);
        // stop() can deliver one last final transcript before the end event.
        timer = window.setTimeout(() => finish("Review your text and try again if needed.", true), 5000);
        try {
          engine.stop();
        } catch {
          finish(unavailable, true);
        }
      },
    };

    try {
      engine = new Engine();
      engine.lang = language;
      engine.continuous = field === "description";
      engine.interimResults = true;
      engine.onstart = () => {
        if (current.current !== session || finishing) return;
        window.clearTimeout(timer);
        setActive({ field, phase: "listening" });
      };
      engine.onresult = ({ results }) => {
        if (current.current !== session) return;
        // Each event contains the whole session, with a replaceable interim tail.
        let preview = initial;
        for (const result of Array.from(results)) {
          preview = append(preview, result[0]?.transcript.trim() ?? "");
          if (result.isFinal) confirmed = preview;
        }
        if (confirmed.length > limit) {
          confirmed = confirmed.slice(0, limit).replace(/[\uD800-\uDBFF]$/, "");
          finish(full, true);
          return;
        }
        update(preview.slice(0, limit));
      };
      engine.onerror = ({ error }) => finish(messages.get(error) ?? unavailable, true);
      engine.onnomatch = () => finish(noSpeech, true);
      engine.onend = () => finish(confirmed === initial ? noSpeech : "");
      current.current = session;
      setActive({ field, phase: "starting" });
      timer = window.setTimeout(() => finish(unavailable, true), 30000);
      engine.start();
    } catch (cause) {
      const message = cause instanceof DOMException && cause.name === "NotAllowedError"
        ? micAccess
        : unavailable;
      if (current.current === session) finish(message, true);
      else setError(message);
    }
  }

  return { supported, active, error, start, stop: () => current.current?.stop() };
}
