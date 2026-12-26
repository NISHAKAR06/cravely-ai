import { useCallback, useEffect, useRef, useState } from 'react';

const VOICE_SPEAK_KEY = 'twiggy_voice_speak_enabled';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionResultListLike {
  length: number;
  [index: number]: SpeechRecognitionResultLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: SpeechRecognitionResultListLike;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function stripMarkdownForSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, '')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_~>-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function useVoice() {
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [speakEnabled, setSpeakEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem(VOICE_SPEAK_KEY) === '1';
    } catch {
      return false;
    }
  });

  const recognitionSupported = Boolean(getSpeechRecognitionCtor());
  const synthesisSupported =
    typeof window !== 'undefined' && 'speechSynthesis' in window;

  useEffect(() => {
    try {
      localStorage.setItem(VOICE_SPEAK_KEY, speakEnabled ? '1' : '0');
    } catch {
      // ignore storage errors
    }
  }, [speakEnabled]);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // ignore
        }
        recognitionRef.current = null;
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
    }
    setListening(false);
  }, []);

  const startListening = useCallback(
    (onTranscript: (text: string, isFinal: boolean) => void) => {
      const Ctor = getSpeechRecognitionCtor();
      if (!Ctor) {
        setVoiceError('Voice input is not supported in this browser.');
        return;
      }
      setVoiceError(null);

      // Stop any ongoing speech playback while user speaks
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore
        }
        setSpeakingId(null);
      }

      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // ignore
        }
      }

      const recognition = new Ctor();
      recognition.lang = 'en-IN';
      recognition.continuous = false;
      recognition.interimResults = true;

      recognition.onresult = (event) => {
        let transcript = '';
        let hasFinal = false;
        for (let i = 0; i < event.results.length; i += 1) {
          const result = event.results[i];
          if (result?.[0]?.transcript) {
            transcript += result[0].transcript;
          }
          if (result?.isFinal) hasFinal = true;
        }
        onTranscript(transcript.trim(), hasFinal);
      };

      recognition.onerror = (event) => {
        if (event.error === 'no-speech') {
          setVoiceError('No speech detected. Try again.');
        } else if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setVoiceError('Microphone permission denied.');
        } else if (event.error !== 'aborted') {
          setVoiceError('Could not capture voice input.');
        }
        setListening(false);
      };

      recognition.onend = () => {
        setListening(false);
        recognitionRef.current = null;
      };

      recognitionRef.current = recognition;
      try {
        setListening(true);
        recognition.start();
      } catch {
        setListening(false);
        recognitionRef.current = null;
        setVoiceError('Could not start microphone.');
      }
    },
    []
  );

  const stopSpeaking = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    setSpeakingId(null);
  }, []);

  const speak = useCallback(
    (text: string, messageId?: string) => {
      if (!synthesisSupported) return;
      const cleaned = stripMarkdownForSpeech(text);
      if (!cleaned) return;
      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(cleaned);
        utterance.lang = 'en-IN';
        utterance.rate = 1.02;
        utterance.onend = () => setSpeakingId(null);
        utterance.onerror = () => setSpeakingId(null);
        setSpeakingId(messageId ?? 'active');
        window.speechSynthesis.speak(utterance);
      } catch {
        setSpeakingId(null);
      }
    },
    [synthesisSupported]
  );

  const toggleSpeakEnabled = useCallback(() => {
    setSpeakEnabled((prev) => {
      const next = !prev;
      if (!next) stopSpeaking();
      return next;
    });
  }, [stopSpeaking]);

  return {
    recognitionSupported,
    synthesisSupported,
    listening,
    voiceError,
    setVoiceError,
    speakEnabled,
    speakingId,
    startListening,
    stopListening,
    speak,
    stopSpeaking,
    toggleSpeakEnabled,
  };
}

