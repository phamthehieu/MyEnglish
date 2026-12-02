/**
 * Lightweight zero-dependency Canvas Confetti utility, in the colours of the app (docs/design/animation-upgrade-plan.md M10).
 * Meant for big moments only (a stage, the first session, a level up, a chest) and short: about 1200ms (plan: ≤1.5s).
 */

interface Particle {
  x: number;
  y: number;
  size: number;
  color: string;
  speedX: number;
  speedY: number;
  rotation: number;
  rotationSpeed: number;
  opacity: number;
}

/**
 * The app's colour tokens (index.css, "H S% L%" triplets used as hsl(var(--x))), read when the confetti starts so
 * it matches the light or the dark look. The light look's values stand in for a variable that cannot be read
 * (no DOM in the tests, or a token renamed).
 */
const TOKEN_COLORS: ReadonlyArray<readonly [name: string, fallback: string]> = [
  ["--success", "142 72% 29%"],
  ["--streak", "24 95% 42%"],
  ["--skill-vocab", "243 75% 55%"],
  ["--skill-speak", "192 91% 28%"],
  ["--skill-grammar", "32 95% 34%"],
  ["--skill-sound", "346 77% 43%"],
];

const HSL_TRIPLET = /^(-?[\d.]+(?:deg)?)[\s,]+([\d.]+%)[\s,]+([\d.]+%)$/;

/** "142 72% 29%" → "hsl(142, 72%, 29%)" (the comma form every canvas reads); null for anything else */
export function tokenToHsl(value: string | null | undefined): string | null {
  const m = HSL_TRIPLET.exec((value ?? "").trim());
  return m ? `hsl(${m[1]}, ${m[2]}, ${m[3]})` : null;
}

/** The confetti colours: the app's tokens as they are on screen now */
export function confettiColors(): string[] {
  let style: CSSStyleDeclaration | null = null;
  try {
    if (typeof getComputedStyle === "function" && typeof document !== "undefined" && document.documentElement) {
      style = getComputedStyle(document.documentElement);
    }
  } catch {
    style = null;
  }
  return TOKEN_COLORS.map(([name, fallback]) => tokenToHsl(style?.getPropertyValue(name)) ?? tokenToHsl(fallback)!);
}

/** Longest burst: the slow Android WebViews stay smooth (docs/design/animation-upgrade-plan.md, "Máy yếu") */
const MAX_CONFETTI_MS = 1500;

export function triggerConfetti(requestedMs: number = 1200): void {
  if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
    return;
  }
  const durationMs = Math.min(requestedMs, MAX_CONFETTI_MS);

  const canvas = document.createElement("canvas");
  canvas.style.position = "fixed";
  canvas.style.top = "0";
  canvas.style.left = "0";
  canvas.style.width = "100vw";
  canvas.style.height = "100vh";
  canvas.style.pointerEvents = "none";
  canvas.style.zIndex = "99999";
  document.body.appendChild(canvas);

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    canvas.remove();
    return;
  }

  const resize = () => {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
  };
  resize();

  const particleCount = 80;
  const particles: Particle[] = [];
  const colors = confettiColors();

  for (let i = 0; i < particleCount; i++) {
    particles.push({
      x: canvas.width / 2 + (Math.random() - 0.5) * 200,
      y: canvas.height * 0.45 + (Math.random() - 0.5) * 100,
      size: Math.random() * 8 + 5,
      color: colors[Math.floor(Math.random() * colors.length)],
      speedX: (Math.random() - 0.5) * 14,
      speedY: (Math.random() - 0.9) * 16,
      rotation: Math.random() * 360,
      rotationSpeed: (Math.random() - 0.5) * 10,
      opacity: 1,
    });
  }

  const startTime = Date.now();

  function animate() {
    if (!ctx) return;
    const elapsed = Date.now() - startTime;
    if (elapsed > durationMs) {
      canvas.remove();
      return;
    }

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const progress = elapsed / durationMs;
    const fadeOut = progress > 0.7 ? (1 - progress) / 0.3 : 1;

    for (const p of particles) {
      p.x += p.speedX;
      p.y += p.speedY;
      p.speedY += 0.45; // gravity
      p.speedX *= 0.98; // air resistance
      p.rotation += p.rotationSpeed;
      p.opacity = fadeOut;

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate((p.rotation * Math.PI) / 180);
      ctx.globalAlpha = Math.max(0, p.opacity);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
      ctx.restore();
    }

    requestAnimationFrame(animate);
  }

  requestAnimationFrame(animate);
}
