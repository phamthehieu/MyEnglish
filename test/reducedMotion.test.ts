import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { triggerConfetti } from "@/utils/confetti";

describe("prefers-reduced-motion", () => {
  const originalMatchMedia = window.matchMedia;
  const originalDocument = (globalThis as { document?: unknown }).document;
  const createElementSpy = vi.fn();

  beforeEach(() => {
    createElementSpy.mockReset();
    createElementSpy.mockReturnValue({
      style: {},
      getContext: () => null,
      remove: vi.fn(),
    });
    (globalThis as { document: unknown }).document = {
      createElement: createElementSpy,
      body: { appendChild: vi.fn() },
    };
  });

  afterEach(() => {
    window.matchMedia = originalMatchMedia;
    if (originalDocument === undefined) {
      delete (globalThis as { document?: unknown }).document;
    } else {
      (globalThis as { document: unknown }).document = originalDocument;
    }
  });

  it("triggerConfetti does not create a canvas when prefers-reduced-motion: reduce is active", () => {
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query === "(prefers-reduced-motion: reduce)",
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    triggerConfetti(500);
    expect(createElementSpy).not.toHaveBeenCalled();
  });

  it("triggerConfetti creates a canvas overlay when motion is allowed", () => {
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    triggerConfetti(10);
    expect(createElementSpy).toHaveBeenCalledWith("canvas");
  });
});
