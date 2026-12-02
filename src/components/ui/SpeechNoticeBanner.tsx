import { useState } from "react";
import { Info, X } from "lucide-react";
import { asrAvailable, speechUnavailableText } from "@/services/pronunciationCheck";

const DISMISS_KEY = "myenglish_speech_notice_dismissed";

function isDismissed(): boolean {
  try {
    return localStorage.getItem(DISMISS_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * Compact, dismissible banner shown when microphone speech scoring is unavailable (e.g. iOS build, desktop).
 * Avoids repeating identical warning text below every speaking header.
 */
export default function SpeechNoticeBanner({ className = "" }: { className?: string }) {
  const [hidden, setHidden] = useState(isDismissed);

  if (asrAvailable() || hidden) return null;

  const dismiss = () => {
    setHidden(true);
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {}
  };

  return (
    <div
      role="status"
      className={`flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:border-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-300 ${className}`}
    >
      <Info className="h-4 w-4 shrink-0 text-teal-700 dark:text-teal-300" aria-hidden="true" />
      <p className="min-w-0 flex-1 leading-relaxed">{speechUnavailableText()}</p>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Ẩn thông báo micro"
        className="-my-1.5 -mr-1.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}
