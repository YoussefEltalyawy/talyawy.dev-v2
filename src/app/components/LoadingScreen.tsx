"use client";

import { useEffect, useRef, useState } from "react";

// Small figlet-style "talyawy" wordmark. Deliberately plain ASCII (no
// canvas, no webfont dependency) so it paints in the very first frame,
// on the system monospace stack, before any of the site's self-hosted
// fonts or the WebGL hero have had a chance to arrive.
const ASCII_LOGO =
  " _        _                       \n" +
  "| |_ __ _| |_  _ __ ___ __ ___  _ \n" +
  "|  _/ _` | | || / _` \\ V  V / || |\n" +
  " \\__\\__,_|_|\\_, \\__,_|\\_/\\_/ \\_, |\n" +
  "            |__/             |__/";

// Rotating flavor text — purely cosmetic, cycles while we wait on the
// real readiness signals below. Kept short and dry-technical rather than
// twee, matching the ascii-terminal tone of the rest of the site.
const STATUS_MESSAGES = [
  "loading shaders",
  "compiling glass",
  "waking the wave",
  "calibrating pixels",
  "warming up webgl",
  "summoning talyawy",
];

// Hard ceiling: no matter what fails to fire (a stalled font fetch, a
// hero that never dispatches its ready event because of some future
// refactor), the overlay is never allowed to sit on screen longer than
// this before tearing itself down.
const MAX_WAIT_MS = 6000;
// Once every real signal is in, hold at 100% for a beat so the bar's
// completion is perceptible before the fade starts.
const HOLD_AT_100_MS = 250;
const FADE_MS = 500;
const STATUS_CYCLE_MS = 850;

export default function LoadingScreen() {
  const [progress, setProgress] = useState(0);
  const [statusIndex, setStatusIndex] = useState(0);
  const [fading, setFading] = useState(false);
  const [removed, setRemoved] = useState(false);

  const fontsReadyRef = useRef(false);
  const heroReadyRef = useRef(false);
  const doneRef = useRef(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    let progressTimer: ReturnType<typeof setInterval> | null = null;
    let statusTimer: ReturnType<typeof setInterval> | null = null;
    let holdTimer: ReturnType<typeof setTimeout> | null = null;
    let fadeTimer: ReturnType<typeof setTimeout> | null = null;
    let maxWaitTimer: ReturnType<typeof setTimeout> | null = null;

    // Cosmetic progress: eases up toward 92% while we wait on the real
    // signals, then only jumps to 100 once they actually resolve — the
    // bar is never allowed to lie about being finished.
    progressTimer = setInterval(() => {
      setProgress((p) => {
        if (p >= 92) return p;
        const remaining = 92 - p;
        return p + Math.max(0.6, remaining * 0.06);
      });
    }, 90);

    if (!reduceMotion) {
      statusTimer = setInterval(() => {
        setStatusIndex((i) => (i + 1) % STATUS_MESSAGES.length);
      }, STATUS_CYCLE_MS);
    }

    const finish = () => {
      if (doneRef.current) return;
      doneRef.current = true;
      if (progressTimer) clearInterval(progressTimer);
      if (statusTimer) clearInterval(statusTimer);
      if (maxWaitTimer) clearTimeout(maxWaitTimer);
      setProgress(100);
      holdTimer = setTimeout(() => {
        setFading(true);
        fadeTimer = setTimeout(() => setRemoved(true), FADE_MS);
      }, HOLD_AT_100_MS);
    };

    const checkReady = () => {
      if (fontsReadyRef.current && heroReadyRef.current) finish();
    };

    // Signal 1: the two self-hosted webfonts (PP Editorial New, KH Teka)
    // have loaded and laid out. `document.fonts` isn't available in every
    // browser, so fall back to "ready" immediately if it's missing.
    if ("fonts" in document) {
      document.fonts.ready.then(() => {
        fontsReadyRef.current = true;
        checkReady();
      });
    } else {
      fontsReadyRef.current = true;
    }

    // Signal 2: the hero's own intro timeline has actually started —
    // dispatched from Hero.tsx the moment its readiness checks (or its
    // own internal safety-net timeout) resolve. This is the same gate
    // the hero uses to reveal itself, so the loading screen hands off
    // to it at the exact right moment instead of guessing.
    const onHeroReady = () => {
      heroReadyRef.current = true;
      checkReady();
    };
    window.addEventListener("hero:ready", onHeroReady);

    // Safety net — never block the page indefinitely.
    maxWaitTimer = setTimeout(finish, MAX_WAIT_MS);

    return () => {
      if (progressTimer) clearInterval(progressTimer);
      if (statusTimer) clearInterval(statusTimer);
      if (holdTimer) clearTimeout(holdTimer);
      if (fadeTimer) clearTimeout(fadeTimer);
      if (maxWaitTimer) clearTimeout(maxWaitTimer);
      window.removeEventListener("hero:ready", onHeroReady);
    };
  }, []);

  if (removed) return null;

  return (
    <div
      aria-hidden={fading}
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-[9999] flex flex-col justify-end bg-[#ede2d4] transition-opacity ease-out"
      style={{
        opacity: fading ? 0 : 1,
        transitionDuration: `${FADE_MS}ms`,
        pointerEvents: fading ? "none" : "auto",
      }}
    >
      <div className="flex items-end justify-between gap-4 px-4 pb-4 sm:px-8 sm:pb-8">
        <pre
          className="select-none leading-[1.15] text-[#3a352f]"
          style={{
            fontFamily:
              "ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace",
            fontSize: "clamp(7px, 1.6vw, 12px)",
          }}
        >
          {ASCII_LOGO}
        </pre>

        <div className="flex flex-col items-end gap-2">
          <span
            className="select-none text-right text-[10px] uppercase tracking-[0.15em] text-[#3a352f]/70 sm:text-xs"
            style={{
              fontFamily:
                "ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace",
            }}
          >
            {STATUS_MESSAGES[statusIndex]}
          </span>

          <div
            className="h-4 w-[140px] overflow-hidden sm:h-5 sm:w-[200px]"
            style={{
              backgroundColor: "#465443",
              backgroundImage:
                "repeating-linear-gradient(135deg, rgba(255,255,255,0.16) 0px, rgba(255,255,255,0.16) 2px, transparent 2px, transparent 4px)",
            }}
          >
            <div
              className="h-full bg-[#2c3f2c] transition-[width] duration-150 ease-out"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}