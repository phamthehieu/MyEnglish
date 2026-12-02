import { useCallback, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { useFlip } from "@/lib/motion";

/**
 * The height of the box given `ref`, kept up to date (new tiles, window resized, bigger text). A board where the
 * learner builds a sentence gives its answer box the bank's height from the start: the answer box then never grows
 * a line and pushes the bank down while the learner taps. A callback ref: it follows a box that is hidden and shown
 * again, and measures before the first paint.
 */
export function useBoxHeight<T extends HTMLElement>(): [(el: T | null) => void, number | undefined] {
  const [height, setHeight] = useState<number>();
  const observer = useRef<ResizeObserver | null>(null);
  const ref = useCallback((el: T | null) => {
    observer.current?.disconnect();
    observer.current = null;
    if (!el) return;
    setHeight(el.offsetHeight);
    if (typeof ResizeObserver === "undefined") return;
    observer.current = new ResizeObserver(() => setHeight(el.offsetHeight));
    observer.current.observe(el);
  }, []);
  return [ref, height];
}

/**
 * A tile never wraps its words onto two lines nor shrinks at the end of a row (it moves to the next row whole),
 * and has the same size in the bank, in the answer and as an empty slot.
 */
export const TILE_SHAPE = "inline-flex shrink-0 max-w-full items-center whitespace-nowrap overflow-hidden text-ellipsis";

const BOX = "rounded-xl border-2 p-2 flex flex-wrap content-start gap-1.5";
const TILE = cn(TILE_SHAPE, "px-3 min-h-11 rounded-xl border text-sm font-semibold");
const TILE_FREE =
  "border-slate-200 bg-white text-slate-900 hover:border-teal-600/50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100";
const TILE_PLACED = "border-teal-700 bg-teal-700 text-white dark:border-teal-700 dark:bg-teal-700";
const TILE_SLOT = "border-dashed border-slate-200 bg-slate-100 text-transparent select-none dark:border-zinc-700 dark:bg-zinc-800/60";

export interface BoardTile {
  id: string;
  text: string;
}

/**
 * Word tiles to build a sentence, laid out so nothing moves while the learner taps:
 *  - a tile taken from the bank leaves an empty slot of its size: the other tiles stay where they are
 *  - the answer box is as tall as the bank from the start (the same words fit in it): it does not grow
 *  - a tapped tile glides from where it was to where it lands, both ways, and the words after a word taken out of
 *    the answer slide back into place (FLIP: transform only; at once under Reduce Motion)
 * `tiles`: the bank, in its order; `chosen`: the answer, in the order tapped.
 */
export default function WordTileBoard<T extends BoardTile>({
  tiles,
  chosen,
  onPick,
  onUnpick,
  disabled = false,
  showBank = true,
}: {
  tiles: readonly T[];
  chosen: readonly T[];
  onPick: (tile: T) => void;
  onUnpick: (tile: T) => void;
  disabled?: boolean;
  /** Hidden once the sentence is done: the answer box then fits the sentence */
  showBank?: boolean;
}) {
  const [bankRef, bankHeight] = useBoxHeight<HTMLDivElement>();
  const flip = useFlip();
  const answerRef = useRef<HTMLDivElement>(null);
  const taken = new Set(chosen.map((t) => t.id));
  // Before a word leaves the answer: where every word of the answer is, so the ones after it slide back
  const captureAnswer = () =>
    answerRef.current?.querySelectorAll<HTMLElement>("[data-tile]").forEach((el) => flip.capture(el.dataset.tile!, el));
  return (
    <>
      <div
        ref={answerRef}
        className={cn(BOX, "min-h-[3.25rem] border-dashed border-slate-200 dark:border-zinc-700")}
        style={showBank && bankHeight ? { minHeight: bankHeight } : undefined}
      >
        {chosen.map((t) => (
          <button
            key={t.id}
            ref={flip.land(t.id)}
            data-tile={t.id}
            type="button"
            disabled={disabled}
            onClick={() => {
              captureAnswer();
              onUnpick(t);
            }}
            className={cn(TILE, TILE_PLACED)}
          >
            {t.text}
          </button>
        ))}
      </div>
      {showBank && (
        // Same border and padding as the answer box (transparent): the same width, so the words wrap the same way
        <div ref={bankRef} className={cn(BOX, "border-transparent")}>
          {tiles.map((t) =>
            taken.has(t.id) ? (
              <span key={t.id} aria-hidden="true" className={cn(TILE, TILE_SLOT, "animate-in fade-in duration-fast")}>
                {t.text}
              </span>
            ) : (
              <button
                key={t.id}
                ref={flip.land(t.id)}
                type="button"
                disabled={disabled}
                onClick={(e) => {
                  flip.capture(t.id, e.currentTarget);
                  onPick(t);
                }}
                className={cn(TILE, TILE_FREE)}
              >
                {t.text}
              </button>
            )
          )}
        </div>
      )}
    </>
  );
}
