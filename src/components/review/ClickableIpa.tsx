import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { Volume2, X } from "lucide-react";
import type { PronunciationLesson } from "@/types/pronunciation";
import { loadPhonemeLessons } from "@/services/pronunciation";
import { getMetWordsForPhoneme, recordMetPhonemesFromIpa, tokenizeIpa } from "@/services/ipaPhonemes";
import SoundIntro from "../dashboard/SoundIntro";
import { handleSpeak, stopSpeaking } from "./speech";

/** Provided by FlashcardReview when a focus session timer is active so inspecting an IPA sound pauses the clock. */
export const FocusHoldContext = createContext<((hold: boolean) => void) | null>(null);

export const OPEN_PHONEME_EVENT = "myenglish-open-phoneme";

interface ClickableIpaProps {
  ipa: string;
  word?: string;
  className?: string;
}

/**
 * Splits an IPA string into interactive phoneme buttons (#36).
 * Tapping a sound pauses TTS & active Focus timers, logs `"seen in word X"`, and opens SoundIntro.
 */
export default function ClickableIpa({ ipa, word, className = "" }: ClickableIpaProps) {
  const tokens = useMemo(() => tokenizeIpa(ipa), [ipa]);
  const holdFocus = useContext(FocusHoldContext);
  const [activeLesson, setActiveLesson] = useState<PronunciationLesson | null>(null);
  const [metWords, setMetWords] = useState<string[]>([]);

  useEffect(() => {
    if (!activeLesson) return;
    stopSpeaking();
    holdFocus?.(true);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setActiveLesson(null);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      stopSpeaking();
      holdFocus?.(false);
    };
  }, [activeLesson, holdFocus]);

  const openPhoneme = async (lessonId: string) => {
    stopSpeaking();
    recordMetPhonemesFromIpa(ipa, word);
    try {
      const { lessons } = await loadPhonemeLessons();
      const found = lessons.find((l) => l.id === lessonId) ?? null;
      if (found) {
        setMetWords(getMetWordsForPhoneme(found.id));
        setActiveLesson(found);
      }
    } catch {
      /* chart not available */
    }
  };

  const navigateToTab = (mode: "practice" | "free") => {
    if (!activeLesson) return;
    const lessonId = activeLesson.id;
    setActiveLesson(null);
    window.dispatchEvent(new CustomEvent(OPEN_PHONEME_EVENT, { detail: { lessonId, mode } }));
  };

  return (
    <>
      <span
        className={`inline-flex flex-wrap items-baseline font-mono select-text ${className}`}
        title="Bấm vào âm IPA để xem khẩu hình và luyện phát âm (âm màu vàng là âm người Việt hay nhầm)"
      >
        {tokens.map((t, idx) =>
          t.lessonId ? (
            <button
              key={`${t.lessonId}-${idx}`}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void openPhoneme(t.lessonId!);
              }}
              aria-label={`Học âm /${t.canonicalSym}/`}
              className={`rounded px-0.5 transition-colors hover:bg-teal-100 dark:hover:bg-teal-500/20 focus:outline-none focus:ring-1 focus:ring-teal-500 ${
                t.isPitfall
                  ? "text-amber-700 dark:text-amber-300 font-semibold underline decoration-dotted decoration-amber-500/70 underline-offset-4"
                  : "text-teal-700 dark:text-teal-300 hover:text-teal-900 dark:hover:text-teal-100"
              }`}
            >
              {t.text}
            </button>
          ) : (
            <span key={`sep-${idx}`} className="text-slate-500 dark:text-zinc-400">
              {t.text}
            </span>
          )
        )}
      </span>

      {activeLesson && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={activeLesson.title}
          onClick={() => setActiveLesson(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 sm:p-5 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative flex h-[min(90dvh,42rem)] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-slate-200 bg-[#f7f8fa] p-4 shadow-2xl dark:border-zinc-800 dark:bg-zinc-950"
          >
            <button
              type="button"
              onClick={() => setActiveLesson(null)}
              aria-label="Đóng bài âm"
              className="sr-only"
            >
              Đóng <X className="w-4 h-4" />
            </button>
            {metWords.length > 0 && (
              <div className="mb-2.5 flex flex-wrap items-center gap-1.5 rounded-xl border border-teal-200 bg-white px-3 py-2 text-xs dark:border-zinc-800 dark:bg-zinc-900">
                <span className="font-semibold text-teal-800 dark:text-teal-300">Từ bạn đã gặp:</span>
                {metWords.slice(0, 6).map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => handleSpeak(w)}
                    className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-0.5 font-mono font-semibold text-teal-800 hover:bg-teal-100 dark:bg-teal-500/10 dark:text-teal-300"
                  >
                    <Volume2 className="w-3 h-3" />
                    {w}
                  </button>
                ))}
              </div>
            )}
            <div className="min-h-0 flex-1 flex flex-col">
              <SoundIntro
                lesson={activeLesson}
                onPractice={() => navigateToTab("practice")}
                onFree={() => navigateToTab("free")}
                onBack={() => setActiveLesson(null)}
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
