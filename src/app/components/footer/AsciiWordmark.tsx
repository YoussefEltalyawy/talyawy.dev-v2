"use client";

import { useEffect, useRef, useState } from "react";
import { useDeviceTier } from "@/app/hooks/useDeviceTier";

// Density tiers, light → dense. Each tier holds a few characters of
// similar visual weight, and the render loop cycles through them over
// time — this is what gives the wordmark texture/variety instead of it
// reading as mostly "@" and "%": a cell's *density* still comes from real
// ink coverage, but which glyph represents that density keeps changing.
const RAMP_TIERS: string[][] = [
  [".", "'", "`"],
  [",", ":", ";"],
  ["-", "_", "~"],
  ["\"", "^", "'"],
  ["=", "+", "*"],
  ["<", ">", "/"],
  ["\\", "|", "?"],
  ["!", "(", ")"],
  ["#", "%", "&", "@"],
];
const CURSOR_RADIUS = 170; // px, influence radius around the control point
const MAX_DISPLACEMENT = 6; // px, nudge amount
const CHAR_CYCLE_SPEED = 3.2; // higher = glyphs flicker through their tier faster
const MOUSE_CHASE = 0.22; // higher = the control point catches up to its target faster
const IDLE_COLOR = "#e8ddd0"; // cream — matches contact/footer text color
const HOT_COLOR = "#8adaaa"; // mint — matches the contact dither accent
// ASCII glyphs are drawn in a plain monospace face, not the italic serif
// used to build the mask — punctuation characters like @ % # render as
// clean, consistent shapes in monospace, whereas an italic serif skews
// and thins them in ways that hurt legibility at small sizes.
const GLYPH_FONT_STACK =
  "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

type Cell = {
  x: number;
  y: number;
  coverage: number; // 0–1, how much of this cell's area is inked
  flickerPhase: number;
  variantSeed: number; // desyncs character cycling between cells
};

export default function AsciiWordmark({
  text = "talyawy",
  className = "",
}: {
  text?: string;
  className?: string;
}) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const tier = useDeviceTier();
  const [reducedMotion, setReducedMotion] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [hasCursor, setHasCursor] = useState(false);
  const mouseRef = useRef({ x: 0, y: 0, active: false });
  const smoothPointRef = useRef({ x: -9999, y: -9999 });
  const isVisibleRef = useRef(false);

  useEffect(() => {
    setMounted(true);
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener("change", handler);
    
    // Check for mobile devices and cursor support
    const mobileMq = window.matchMedia("(max-width: 768px)");
    setIsMobile(mobileMq.matches);
    const mobileHandler = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    mobileMq.addEventListener("change", mobileHandler);
    
    setHasCursor("ontouchstart" in window ? false : true);
    
    return () => {
      mq.removeEventListener("change", handler);
      mobileMq.removeEventListener("change", mobileHandler);
    };
  }, []);

  const isHighTier = tier === "high";

  useEffect(() => {
    if (!mounted || !isHighTier) return;

    const wrapper = wrapperRef.current;
    const canvas = canvasRef.current;
    if (!wrapper || !canvas) return;

    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let cells: Cell[] = [];
    let cellSize = 16;
    let fontFamily = "serif";
    let fontSizePx = 96;
    
    // Mobile-specific settings
    const localIsMobile = isMobile;
    const localHasCursor = hasCursor;

    // Reads the real generated font-family name off the CSS variable that
    // next/font/local sets on <html>, so canvas text uses the same
    // PP Editorial italic face as the rest of the site instead of a
    // system fallback.
    const resolveFont = () => {
      const raw = getComputedStyle(document.documentElement)
        .getPropertyValue("--font-editorial")
        .trim();
      fontFamily = raw ? raw : "serif";
    };

    // Renders the wordmark to an offscreen canvas once, then walks a grid
    // over it sampling coverage to decide each cell's local ink density.
    // This bitmap is only rebuilt on resize/font-load — every animation
    // frame just repositions + redraws the already-known cells.
    const buildMask = () => {
      const rect = wrapper.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = rect.width;
      height = rect.height;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Larger font on mobile so the wordmark is easier to read at a glance,
      // and slightly tighter upper bound on desktop so the mask never
      // overshoots the wrapper on huge viewports.
      const fontScale = localIsMobile ? 0.24 : 0.22;
      const maxFont = localIsMobile ? 320 : 280;
      fontSizePx = Math.min(Math.max(width * fontScale, 88), maxFont);
      // Finer grid than a first pass would suggest — thin italic strokes
      // need enough resolution that a stroke can't fit *between* two
      // sample cells. Bold weight (synthesized by canvas from the 400
      // weight OTF, since only the mask sampling reads this — not what's
      // actually drawn) also fattens strokes so they're easier to hit.
      cellSize = Math.max(6, Math.round(fontSizePx * 0.06));
      
      // Letter spacing: render the text with extra spacing in the mask
      // so each cell has more room around it — this widens the
      // letterforms slightly and makes them read as discrete characters
      // rather than a continuous stroke pattern.
      const letterSpacing = localIsMobile ? fontSizePx * 0.04 : fontSizePx * 0.03;

      const off = document.createElement("canvas");
      off.width = Math.round(width * dpr);
      off.height = Math.round(height * dpr);
      const octx = off.getContext("2d");
      if (!octx) return;
      octx.setTransform(dpr, 0, 0, dpr, 0, 0);
      octx.fillStyle = "#fff";
      octx.font = `italic 700 ${fontSizePx}px ${fontFamily}`;
      octx.textAlign = "center";
      octx.textBaseline = "middle";
      // Slight extra spacing between letters in the mask — makes each
      // character read as a discrete shape rather than a continuous
      // run of glyphs, which the ASCII cells then sample more clearly.
      if ("letterSpacing" in octx) {
        (octx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${letterSpacing}px`;
      }
      octx.fillText(text, width / 2, height / 2);

      const imageData = octx.getImageData(0, 0, off.width, off.height);
      const offW = off.width;
      const offH = off.height;
      const nextCells: Cell[] = [];

      // 3x3 supersample per cell instead of a single center pixel — a
      // cell straddling a thin stroke edge would otherwise sample a gap
      // and get dropped entirely, breaking up the letterform into a
      // scattered, illegible look.
      const SAMPLE_OFFSETS = [0.2, 0.5, 0.8];

      for (let gy = 0; gy < height; gy += cellSize) {
        for (let gx = 0; gx < width; gx += cellSize) {
          let sum = 0;
          let count = 0;
          for (const oy of SAMPLE_OFFSETS) {
            for (const ox of SAMPLE_OFFSETS) {
              const px = Math.min(
                offW - 1,
                Math.round((gx + cellSize * ox) * dpr)
              );
              const py = Math.min(
                offH - 1,
                Math.round((gy + cellSize * oy) * dpr)
              );
              const idx = (py * offW + px) * 4;
              sum += imageData.data[idx + 3] ?? 0;
              count++;
            }
          }
          const coverage = sum / count / 255;
          if (coverage > 0.1) {
            nextCells.push({
              x: gx + cellSize / 2,
              y: gy + cellSize / 2,
              coverage,
              flickerPhase: Math.random() * Math.PI * 2,
              variantSeed: Math.random(),
            });
          }
        }
      }
      cells = nextCells;
    };

    resolveFont();
    // Some browsers report a font "ready" before local OTF glyphs are
    // actually painted on first layout — rebuild once fonts settle so the
    // mask isn't sampled off the fallback serif.
    document.fonts.ready.then(() => {
      resolveFont();
      buildMask();
    });
    buildMask();

    const ro = new ResizeObserver(() => buildMask());
    ro.observe(wrapper);

    const io = new IntersectionObserver(
      ([entry]) => {
        isVisibleRef.current = entry.isIntersecting;
      },
      { threshold: 0 }
    );
    io.observe(wrapper);

    let rafId = 0;
    let elapsed = 0;
    let last = performance.now();
    let wasHidden = false;

    const handleVisibility = () => {
      if (document.hidden) {
        isVisibleRef.current = false;
      } else {
        // Page is visible again — re-check intersection (the IO callback
        // doesn't fire from a tab switch on its own) and reset the frame
        // clock so the next dt isn't a huge jump from the time we were
        // backgrounded. Also drop any stale cursor position so the
        // wordmark doesn't briefly snap to where the mouse *used to* be.
        const rect = wrapper.getBoundingClientRect();
        isVisibleRef.current =
          rect.bottom > 0 &&
          rect.right > 0 &&
          rect.top < window.innerHeight &&
          rect.left < window.innerWidth;
        last = performance.now();
        mouseRef.current.active = false;
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    const handleMove = (e: MouseEvent) => {
      const rect = wrapper.getBoundingClientRect();
      mouseRef.current.x = e.clientX - rect.left;
      mouseRef.current.y = e.clientY - rect.top;
      mouseRef.current.active = true;
    };
    const handleLeave = () => {
      mouseRef.current.active = false;
    };
    window.addEventListener("mousemove", handleMove, { passive: true });
    wrapper.addEventListener("mouseleave", handleLeave);

    const frame = (now: number) => {
      rafId = requestAnimationFrame(frame);
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      if (!isVisibleRef.current) {
        wasHidden = true;
        return;
      }
      // Coming back from a hidden tab — `last` was already reset by
      // handleVisibility, but the very first frame after that can still
      // produce a stale dt if the rAF clock and the visibility event
      // arrived out of order. Skipping the elapsed bump for one frame
      // avoids a single-frame jump in the flicker phase / cycle index.
      if (wasHidden) {
        wasHidden = false;
        return;
      }
      elapsed += dt;

      // When there's no active pointer (mouse left, or touch device that
      // never fires mousemove at all) a slow, small drift takes over as
      // the "control point" instead — kept subtle and contained, not a
      // wide sweep, so it reads as gentle life rather than something
      // visibly circling the wordmark.
      const roamX = width / 2 + Math.sin(elapsed * 0.5) * width * 0.14;
      const roamY = height / 2 + Math.sin(elapsed * 0.34 + 1.3) * height * 0.14;

      const targetX = mouseRef.current.active ? mouseRef.current.x : roamX;
      const targetY = mouseRef.current.active ? mouseRef.current.y : roamY;

      // Chase the target point — real cursor or roam path — so motion
      // reads as fluid rather than snapping.
      smoothPointRef.current.x += (targetX - smoothPointRef.current.x) * MOUSE_CHASE;
      smoothPointRef.current.y += (targetY - smoothPointRef.current.y) * MOUSE_CHASE;
      const mx = smoothPointRef.current.x;
      const my = smoothPointRef.current.y;

      ctx.clearRect(0, 0, width, height);

      ctx.font = `${Math.round(cellSize * 1.35)}px ${GLYPH_FONT_STACK}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      for (const cell of cells) {
        const dx = cell.x - mx;
        const dy = cell.y - my;
        const dist = Math.sqrt(dx * dx + dy * dy);
        // Cursor settings only kick in on devices that actually have a
        // pointer — touch devices and phones stay in a calm, readable
        // idle state where the wordmark just gently flickers.
        const effectiveRadius = localHasCursor && !localIsMobile ? CURSOR_RADIUS : 0;
        const t = Math.max(0, 1 - dist / effectiveRadius);

        // Idle flicker keeps every cell gently alive even far from the
        // control point — runs on every device, just with a calmer
        // amplitude on touch where the cursor effect isn't present to
        // add the second source of motion.
        const idleFlicker =
          Math.sin(elapsed * 2.4 + cell.flickerPhase) * 0.5 + 0.5;

        // Base density comes from this cell's actual ink coverage — the
        // letterform is reconstructed from real per-cell "blackness"
        // rather than one flat character everywhere. Proximity to the
        // control point nudges it slightly further up the ramp on top
        // of that, but only a little — this used to dominate and read
        // as a strong, distracting orb sweeping over the text.
        const tierIndex = Math.min(
          RAMP_TIERS.length - 1,
          Math.round(
            cell.coverage * (RAMP_TIERS.length - 1) +
              idleFlicker * 0.4 +
              t * 0.8
          )
        );
        const options = RAMP_TIERS[tierIndex];
        // Cycle through this tier's character options over time — this
        // is what produces the symbol variety (math/punctuation glyphs
        // constantly rotating) instead of the same one or two characters
        // dominating the whole wordmark. Slightly slower on mobile so
        // the underlying letterform stays easy to recognise.
        const cycleSpeed = localIsMobile ? CHAR_CYCLE_SPEED * 0.55 : CHAR_CYCLE_SPEED;
        const variantIndex =
          Math.floor(elapsed * cycleSpeed + cell.variantSeed * 12) %
          options.length;
        const char = options[variantIndex];

        let drawX = cell.x;
        let drawY = cell.y;
        if (t > 0) {
          const nx = dist > 0.001 ? dx / dist : 0;
          const ny = dist > 0.001 ? dy / dist : 0;
          drawX += nx * t * MAX_DISPLACEMENT;
          drawY += ny * t * MAX_DISPLACEMENT;
        }

        const alpha = 0.55 + cell.coverage * 0.25 + idleFlicker * 0.1 + t * 0.12;
        ctx.globalAlpha = Math.min(alpha, 1);
        // No green orbit on mobile — keep the wordmark in its idle cream
        // colour so the cursor effect stays a desktop/laptop luxury.
        ctx.fillStyle = !localIsMobile && t > 0.05 ? HOT_COLOR : IDLE_COLOR;
        ctx.fillText(char, drawX, drawY);
      }

      ctx.globalAlpha = 1;
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("mousemove", handleMove);
      wrapper.removeEventListener("mouseleave", handleLeave);
    };
  }, [mounted, isHighTier, text, isMobile, hasCursor]);

  // Weak devices skip canvas entirely — cheap static wordmark, styled to
  // still feel like part of the same brand system (reuses the atm-breathe
  // keyframe already defined for Atmosphere's own weak-tier fallback).
  if (!mounted || !isHighTier) {
    return (
      <div
        ref={wrapperRef}
        className={`flex items-center justify-center ${className}`}
      >
        <span
          className="font-editorial italic text-[clamp(3.25rem,17vw,11rem)] leading-none text-[#e8ddd0]/70"
          style={
            !reducedMotion
              ? { animation: "atm-breathe 9s ease-in-out infinite" }
              : undefined
          }
        >
          {text}
        </span>
      </div>
    );
  }

  return (
    <div ref={wrapperRef} className={`relative ${className}`}>
      <canvas ref={canvasRef} aria-hidden style={{ display: "block" }} />
      {/* Visually-hidden real text so the wordmark is still accessible /
          selectable / crawlable — the canvas above is decorative. */}
      <span className="sr-only">{text}</span>
    </div>
  );
}
