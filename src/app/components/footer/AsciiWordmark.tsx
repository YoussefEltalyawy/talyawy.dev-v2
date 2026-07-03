"use client";

import { useEffect, useRef, useState } from "react";
import { useDeviceTier } from "@/app/hooks/useDeviceTier";

// Light → dense ASCII shading ramp. Idle cells sit near their own local
// ink coverage on this ramp; cells near the cursor climb further toward
// the dense end, giving the "distortion" read without the letterforms
// ever losing their actual shape.
const RAMP = [".", ":", "-", "=", "+", "*", "#", "%", "@"];
const CURSOR_RADIUS = 140; // px, influence radius around the pointer
const MAX_DISPLACEMENT = 6; // px, how far cells push away from the cursor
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
  const mouseRef = useRef({ x: -9999, y: -9999 });
  const smoothMouseRef = useRef({ x: -9999, y: -9999 });
  const isVisibleRef = useRef(false);

  useEffect(() => {
    setMounted(true);
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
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
    // over it sampling alpha to decide which cells fall "inside" a letter.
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

      fontSizePx = Math.min(Math.max(width * 0.13, 48), 220);
      // Finer grid than a first pass would suggest — thin italic strokes
      // need enough resolution that a stroke can't fit *between* two
      // sample cells. Bold weight (synthesized by canvas from the 400
      // weight OTF, since only the mask sampling reads this — not what's
      // actually drawn) also fattens strokes so they're easier to hit.
      cellSize = Math.max(6, Math.round(fontSizePx * 0.06));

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
      octx.fillText(text, width / 2, height / 2);

      const imageData = octx.getImageData(0, 0, off.width, off.height);
      const offW = off.width;
      const offH = off.height;
      const nextCells: Cell[] = [];

      // 3x3 supersample per cell instead of a single center pixel — a
      // cell straddling a thin stroke edge would otherwise sample a gap
      // and get dropped entirely, breaking up the letterform into the
      // scattered, illegible look this replaces.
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

    const handleVisibility = () => {
      if (document.hidden) isVisibleRef.current = false;
    };
    document.addEventListener("visibilitychange", handleVisibility);

    const handleMove = (e: MouseEvent) => {
      const rect = wrapper.getBoundingClientRect();
      mouseRef.current.x = e.clientX - rect.left;
      mouseRef.current.y = e.clientY - rect.top;
    };
    const handleLeave = () => {
      mouseRef.current.x = -9999;
      mouseRef.current.y = -9999;
    };
    window.addEventListener("mousemove", handleMove, { passive: true });
    wrapper.addEventListener("mouseleave", handleLeave);

    let rafId = 0;
    let elapsed = 0;
    let last = performance.now();

    const frame = (now: number) => {
      rafId = requestAnimationFrame(frame);
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      if (!isVisibleRef.current) return;
      elapsed += dt;

      // Smoothly chase the raw pointer so the distortion trails slightly
      // rather than snapping — reads as fluid instead of jittery.
      smoothMouseRef.current.x +=
        (mouseRef.current.x - smoothMouseRef.current.x) * 0.15;
      smoothMouseRef.current.y +=
        (mouseRef.current.y - smoothMouseRef.current.y) * 0.15;

      ctx.clearRect(0, 0, width, height);
      ctx.font = `${Math.round(cellSize * 1.35)}px ${GLYPH_FONT_STACK}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      const mx = smoothMouseRef.current.x;
      const my = smoothMouseRef.current.y;

      for (const cell of cells) {
        const dx = cell.x - mx;
        const dy = cell.y - my;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const t = Math.max(0, 1 - dist / CURSOR_RADIUS);

        // Gentle idle flicker so the wordmark feels alive even with no
        // pointer nearby — subtle, not distracting.
        const idleFlicker =
          Math.sin(elapsed * 1.4 + cell.flickerPhase) * 0.5 + 0.5;

        // Base density comes from this cell's actual ink coverage — the
        // letterform is reconstructed from real per-cell "blackness"
        // rather than one flat character everywhere, which is what makes
        // the shapes legible as ascii art. Cursor proximity and idle
        // flicker only push it further up the ramp on top of that.
        const rampIndex = Math.min(
          RAMP.length - 1,
          Math.round(
            cell.coverage * (RAMP.length - 1) +
              idleFlicker * 0.5 +
              t * 2.5
          )
        );
        const char = RAMP[rampIndex];

        let drawX = cell.x;
        let drawY = cell.y;
        if (t > 0) {
          const nx = dist > 0.001 ? dx / dist : 0;
          const ny = dist > 0.001 ? dy / dist : 0;
          drawX += nx * t * MAX_DISPLACEMENT;
          drawY += ny * t * MAX_DISPLACEMENT;
        }

        const alpha = 0.55 + cell.coverage * 0.25 + idleFlicker * 0.08 + t * 0.3;
        ctx.globalAlpha = Math.min(alpha, 1);

        if (t > 0.05) {
          ctx.fillStyle = HOT_COLOR;
          if (t > 0.3) {
            ctx.shadowColor = HOT_COLOR;
            ctx.shadowBlur = 8 * t;
          } else {
            ctx.shadowBlur = 0;
          }
        } else {
          ctx.fillStyle = IDLE_COLOR;
          ctx.shadowBlur = 0;
        }

        ctx.fillText(char, drawX, drawY);
      }

      ctx.shadowBlur = 0;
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
  }, [mounted, isHighTier, text]);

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
          className="font-editorial italic text-[clamp(2.5rem,13vw,9rem)] leading-none text-[#e8ddd0]/70"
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
