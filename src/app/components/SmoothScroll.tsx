"use client";

import { useEffect } from "react";
import Lenis from "lenis";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

if (typeof window !== "undefined") {
  gsap.registerPlugin(ScrollTrigger);
}

export default function SmoothScroll({
  children,
}: {
  children: React.ReactNode;
}) {
  useEffect(() => {
    // Smooth-scroll easing is a non-essential motion effect — skip it
    // entirely for reduced-motion users and just let the browser scroll
    // natively, rather than running Lenis's custom scroll hijack and a
    // perpetual requestAnimationFrame loop for the whole session.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }

    const lenis = new Lenis({
      duration: 1.2,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)), // https://www.desmos.com/calculator/brs54l4xou
      smoothWheel: true,
      orientation: "vertical",
      gestureOrientation: "vertical",
      wheelMultiplier: 1,
      touchMultiplier: 2,
      infinite: false,
    });

    // Every section on the page (Header, WorkSection, ServiceSection,
    // Footer, ContactSection, AtmosphereSection) registers its own
    // ScrollTrigger instance. Previously, Lenis ran on its own private
    // requestAnimationFrame loop while ScrollTrigger read the native
    // scroll position on GSAP's separate ticker — two independent
    // clocks racing each other every frame. That's what produced the
    // "snappy"/stutter feel while swiping, especially on browsers that
    // schedule rAF or scroll events slightly differently than Safari's
    // default WebKit path.
    //
    // The fix (straight from GSAP's own Lenis integration guide): drive
    // Lenis off GSAP's ticker instead of its own rAF loop, and tell
    // ScrollTrigger to recompute on every Lenis scroll tick. This keeps
    // both perfectly in lockstep on a single clock.
    lenis.on("scroll", ScrollTrigger.update);

    const tickerUpdate = (time: number) => {
      // GSAP's ticker time is in seconds; Lenis expects milliseconds.
      lenis.raf(time * 1000);
    };
    gsap.ticker.add(tickerUpdate);

    // GSAP's ticker normally tries to "catch up" after a long stall
    // (e.g. a tab backgrounded, or a slow device hitching) by playing
    // animations faster than real-time for a moment. Combined with a
    // Lenis-driven scroll, that catch-up behavior is exactly what reads
    // as a jarring "snap". Disabling lag smoothing means a stall is
    // just a stall — scroll continues at normal speed once the browser
    // catches up, instead of visibly lurching forward.
    gsap.ticker.lagSmoothing(0);

    // The loading screen locks the page's own scroll/touch handling
    // while it's up, but Lenis runs its own independent scroll loop —
    // without also pausing it here, a wheel/touch input during loading
    // would still move Lenis's virtual scroll position, so the page
    // jumps to wherever that ended up the instant the overlay clears.
    const handleLockStart = () => lenis.stop();
    const handleLockEnd = () => lenis.start();
    window.addEventListener("scrolllock:start", handleLockStart);
    window.addEventListener("scrolllock:end", handleLockEnd);

    // LoadingScreen is mounted before SmoothScroll, so its effect can
    // dispatch scrolllock:start before these listeners are attached.
    if (document.documentElement.dataset.scrollLocked === "true") {
      lenis.stop();
    }

    return () => {
      gsap.ticker.remove(tickerUpdate);
      lenis.off("scroll", ScrollTrigger.update);
      lenis.destroy();
      window.removeEventListener("scrolllock:start", handleLockStart);
      window.removeEventListener("scrolllock:end", handleLockEnd);
    };
  }, []);

  return <>{children}</>;
}
