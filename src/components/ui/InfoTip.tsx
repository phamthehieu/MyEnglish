import { useEffect, useId, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Info, X } from "lucide-react";
import { useBackHandler } from "@/lib/backNavigation";
import { usePresence } from "@/lib/motion";
import { EXIT_MOTION } from "./kit";

interface InfoTipProps {
  /** Short dialog title shown above the explanation */
  title: string;
  /** Accessible button label */
  label?: string;
  /** Visual styling: "default" for light/dark surfaces, "onDark" inside the Hero banner */
  tone?: "default" | "onDark";
  /** Compact inline trigger (smaller visual icon, >= 44px touch target via negative margin padding) */
  compact?: boolean;
  className?: string;
  children: ReactNode;
}

/**
 * Accessible "(i)" disclosure trigger + modal bottom-sheet/popover so explanations work cleanly on touch screens
 * without relying on hover-only title tooltips.
 */
export default function InfoTip({
  title,
  label,
  tone = "default",
  compact = false,
  className = "",
  children,
}: InfoTipProps) {
  const [open, setOpen] = useState(false);
  // Closed: the sheet slides back down (a popup on a wide screen shrinks a little) before it goes
  const shown = usePresence(open);
  const titleId = useId();

  useBackHandler(() => {
    setOpen(false);
    return true;
  }, open);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const triggerTone =
    tone === "onDark"
      ? "text-teal-100/90 hover:text-white focus-visible:ring-teal-200/70"
      : "text-slate-500 hover:text-teal-700 dark:text-zinc-400 dark:hover:text-teal-300 focus-visible:ring-teal-600/50";

  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
        aria-label={label ?? `Giải thích: ${title}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 ${
          compact ? "-m-2.5 p-2.5" : "-m-1.5 p-2"
        } ${triggerTone} ${className}`}
      >
        <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
      </button>

      {shown.value &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className={`fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-3 backdrop-blur-[2px] sm:items-center sm:p-4 ${
              shown.exiting ? EXIT_MOTION.fade : ""
            }`}
            onClick={() => setOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby={titleId}
              onClick={(e) => e.stopPropagation()}
              className={`w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl dark:border-zinc-800 dark:bg-zinc-900 ${
                shown.exiting
                  ? "animate-out fade-out slide-out-to-bottom-2 duration-fast ease-in-soft fill-mode-forwards sm:slide-out-to-bottom-0 sm:zoom-out-95"
                  : "animate-in fade-in slide-in-from-bottom-2 duration-150 sm:slide-in-from-bottom-0"
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
                  <Info className="h-5 w-5 shrink-0 text-teal-700 dark:text-teal-300" aria-hidden="true" />
                  <h3 id={titleId}>{title}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Đóng"
                  className="-m-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
              <div className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-zinc-300">{children}</div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="mt-4 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800 dark:bg-teal-700 dark:hover:bg-teal-600"
              >
                Đã hiểu
              </button>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
