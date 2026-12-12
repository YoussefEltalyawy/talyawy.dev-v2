"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { preload } from "react-dom";
import dynamic from "next/dynamic";
import Image from "next/image";
import type * as THREE from "three";
import gsap from "gsap";
import { useDeviceTier } from "@/app/hooks/useDeviceTier";

// Client-split the WebGL scene so the no-WebGL path never downloads Three/R3F/Drei,
// and the initial HTML/JS parse isn't blocked on 3D libraries before tier detection.
const HeroSceneCanvas = dynamic(() => import("./HeroSceneCanvas"), {
  ssr: false,
});

// Worst-case safety net for the intro reveal. This used to be 5000ms, which
// meant that any time the natural readiness path was slow (cold cache, slow
// connection, dev-server compile), the ENTIRE hero — header, wave, and sub
// text, all gated on the same timeline — sat invisible for 5+ seconds. That
// was the single biggest contributor to the reported ~7s LCP. The real
// assets here are self-hosted and small, so the natural path resolves in a
// few hundred ms in the vast majority of cases; this timeout only exists to
// guarantee the page is never stuck on a black screen.
const FALLBACK_ANIMATION_TIMEOUT_MS = 1200;
const READINESS_POLL_INTERVAL_MS = 100;

// If the 3D "talyawy" title still hasn't mounted this long after first
// paint (font fetch stalls, a render error, a stuck promise, etc.) we show
// the same static CSS title used in the no-WebGL path so the word is never
// permanently missing — regardless of what caused the 3D text to fail.
const TITLE_FALLBACK_GRACE_MS = 4000;

// Static CSS title used both for the fully-WebGL-disabled path and as the
// resilience fallback when the 3D text fails to mount in time. Kept as its
// own component so both call sites stay pixel-identical.
function StaticTitleWordmark({ className = "" }: { className?: string }) {
  return (
    <div
      className={`absolute inset-0 flex items-end justify-center px-[4vw] pb-[10vh] pointer-events-none ${className}`}
    >
      <h1 className="font-editorial text-[#c8d8d8] text-[min(19vw,43vh)] leading-none opacity-90 tracking-tighter whitespace-nowrap">
        talyawy
      </h1>
    </div>
  );
}

export default function Hero() {
  const heroRef = useRef<HTMLDivElement>(null);
  const canvasWrapperRef = useRef<HTMLDivElement>(null);
  const waveGroupRef = useRef<THREE.Group | null>(null);
  const textGroupRef = useRef<THREE.Group | null>(null);
  const [isMobile, setIsMobile] = useState(false);
  const [isPortraitMobile, setIsPortraitMobile] = useState<boolean | null>(null);
  const [safeAreaBottom, setSafeAreaBottom] = useState(0);
  const [isContextLost, setIsContextLost] = useState(false);
  const [showTitleFallback, setShowTitleFallback] = useState(false);
  const [isHeroActive, setIsHeroActive] = useState(true);
  const isHeroInViewRef = useRef(true);

  // Hardware-based tier (RAM, cores, WebGL max texture size, GPU renderer
  // string) — NOT a screen-size/mobile check. An iPhone 13 stays on the
  // full shader; a weak-GPU Android tablet drops to the static fallback
  // image, even though both are "mobile" form factors.
  const tier = useDeviceTier();
  const isLowTier = tier === "low";

  // --- Robust readiness tracking via refs ---
  // Each prerequisite sets its ref and calls tryStartAnimation().
  // The animation fires exactly once when ALL conditions are met,
  // regardless of the order the prerequisites resolve.
  const materialRef = useRef<THREE.MeshPhysicalMaterial | null>(null);
  const hasPlayedRef = useRef(false);
  const timelineRef = useRef<gsap.core.Timeline | null>(null);
  const safetyIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const textCaughtUpRef = useRef(false);
  // Guards the "hero:ready" signal so it only ever fires once, and only
  // once the content that would otherwise be a black hole is actually
  // on screen (see signalHeroReady below).
  const heroReadySignaledRef = useRef(false);

  // The loading screen listens for this to know when it's safe to fade
  // itself out. Previously this fired the instant the reveal *timeline
  // started* (still fully transparent), which let the loading screen's
  // own 500ms fade-out finish well before the hero's slower 0.8-1.5s
  // reveal did — exposing the hero's plain black background for the gap
  // in between. Firing it only once the header/wave/text are actually
  // visible (or, on the safety-net path, once we know the title has a
  // fallback in place) means the loading screen only starts disappearing
  // once there's really something to hand off to underneath it.
  const signalHeroReady = useCallback(() => {
    if (heroReadySignaledRef.current) return;
    heroReadySignaledRef.current = true;
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("hero:ready"));
    }
  }, []);

  useEffect(() => {
    const el = heroRef.current;
    if (!el) return;

    const syncActive = () => {
      setIsHeroActive(isHeroInViewRef.current && !document.hidden);
    };

    const io = new IntersectionObserver(
      ([entry]) => {
        isHeroInViewRef.current = entry.isIntersecting;
        syncActive();
      },
      { rootMargin: "200px 0px", threshold: 0 }
    );
    io.observe(el);

    document.addEventListener("visibilitychange", syncActive);
    syncActive();

    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", syncActive);
    };
  }, [tier, isContextLost]);

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 768);
      setIsPortraitMobile(
        window.innerWidth < 768 && window.innerHeight > window.innerWidth
      );
    };
    handleResize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  // Only preload assets actually needed by the resolved tier & viewport:
  // - 3D font JSON only for WebGL tiers (high/low), never for tier "none".
  // - Static wave image only for tiers that render it (low/none), and only
  //   the variant matching the current orientation.
  useEffect(() => {
    if (tier === "pending") return;
    if ((tier === "high" || tier === "low") && !isContextLost) {
      preload("/fonts/editorial.json", {
        as: "fetch",
        crossOrigin: "anonymous",
      });
    }
    if ((tier === "low" || tier === "none" || isContextLost) && isPortraitMobile !== null) {
      preload(
        isPortraitMobile ? "/hero-wave-mobile.webp" : "/hero-wave-fallback.webp",
        { as: "image" }
      );
    }
  }, [tier, isContextLost, isPortraitMobile]);

  useEffect(() => {
    const div = document.createElement("div");
    div.style.paddingBottom = "env(safe-area-inset-bottom)";
    document.body.appendChild(div);
    const pb = parseFloat(window.getComputedStyle(div).paddingBottom);
    document.body.removeChild(div);
    if (!isNaN(pb)) {
      setSafeAreaBottom(pb);
    }
  }, []);

  const forceStartAnimation = useCallback(() => {
    if (hasPlayedRef.current) return;
    hasPlayedRef.current = true;

    if (safetyIntervalRef.current) {
      clearInterval(safetyIntervalRef.current);
      safetyIntervalRef.current = null;
    }

    const tl = gsap.timeline({
      defaults: { ease: "power2.out" },
    });
    timelineRef.current = tl;

    // Step 1: Header Section
    if (isLowTier) {
      tl.to(".anim-header", { opacity: 1, duration: 0.8 });
      tl.fromTo(".anim-header-item", { y: "-100%" }, { y: "0%", duration: 0.8 }, "<");
    } else {
      tl.to(".anim-header", { opacity: 1, filter: "blur(0px)", duration: 1.2 });
      tl.fromTo(".anim-header-item", { y: "-100%" }, { y: "0%", duration: 1.2 }, "<");
    }

    // Step 2: Canvas Wrapper
    if (canvasWrapperRef.current) {
      if (isLowTier) {
        tl.to(
          canvasWrapperRef.current,
          { opacity: 1, duration: 0.8 },
          "-=0.2"
        );
      } else {
        tl.to(
          canvasWrapperRef.current,
          { opacity: 1, filter: "blur(0px)", duration: 1.5 },
          "-=0.2"
        );
      }
      // This is the moment the loading screen should start handing off:
      // the canvas (what's covering the hero's plain black background)
      // has just begun fading in. Signaling here — rather than at the
      // very start of the timeline, or waiting for the whole reveal to
      // finish — means the loading screen's own fade-out overlaps with
      // the canvas becoming visible instead of racing ahead of it, so
      // there's no black gap, while the rest of the intro (wave, text,
      // subtext) keeps animating in on screen exactly as before.
      tl.call(signalHeroReady, undefined, "<");
    } else {
      // No-WebGL / errored path: nothing here will fade in on its own,
      // so there's nothing to wait on.
      signalHeroReady();
    }

    // Step 3: Wave Shader
    if (waveGroupRef.current) {
      if (isLowTier) {
        waveGroupRef.current.position.y = 0;
      } else {
        tl.fromTo(
          waveGroupRef.current.position,
          { y: -2 },
          { y: 0, duration: 1.5 },
          "<"
        );
      }
    }

    // Step 4: Hero Title Material & Position
    if (materialRef.current) {
      if (isLowTier) {
        materialRef.current.opacity = 1;
        materialRef.current.roughness = 0.5;
      } else {
        tl.to(
          materialRef.current,
          { opacity: 1, roughness: 0.5, duration: 1.5 },
          "-=0.5"
        );
      }
    }

    if (textGroupRef.current) {
      if (isLowTier) {
        textGroupRef.current.position.y = 0;
      } else {
        tl.fromTo(
          textGroupRef.current.position,
          { y: -2.5 },
          { y: 0, duration: 1.5 },
          "<"
        );
      }
    }

    if (materialRef.current && textGroupRef.current) {
      textCaughtUpRef.current = true;
    }

    // Step 5: Sub Hero Text
    if (isLowTier) {
      tl.to(
        ".anim-subtext-word",
        { opacity: 1, duration: 0.8 },
        "-=0.5"
      );
    } else {
      tl.to(
        ".anim-subtext-word",
        { opacity: 1, filter: "blur(0px)", duration: 1, stagger: 0.15 },
        "-=0.5"
      );
    }
  }, [isLowTier, signalHeroReady]);

  const tryStartAnimation = useCallback(() => {
    // Guard: only fire once, and only when every piece is ready
    if (tier === "pending") return;
    if (hasPlayedRef.current) return;
    if (
      !materialRef.current ||
      !waveGroupRef.current ||
      !textGroupRef.current ||
      !canvasWrapperRef.current
    )
      return;

    forceStartAnimation();
  }, [tier, forceStartAnimation]);

  // The 1.2s safety-net timeout above can force the header/wave/subtext
  // reveal to start before the liquid-glass text has actually finished
  // loading (slow font fetch, cold cache, first-visit incognito). When
  // that happens, the main timeline's text-reveal step is skipped
  // entirely (materialRef/textGroupRef were still null at the time), and
  // because the timeline only ever runs once, the text would otherwise
  // stay permanently invisible — the "wave shows up but talyawy never
  // does" bug. This gives the text its own standalone catch-up reveal
  // for exactly that late-arrival case, so it always eventually appears
  // instead of being silently dropped.
  const tryCatchUpTextReveal = useCallback(() => {
    // Only relevant once the main timeline has already played without the
    // text — if it hasn't played yet, tryStartAnimation's normal path
    // will include the text reveal as usual.
    if (tier === "pending") return;
    if (!hasPlayedRef.current) return;
    if (textCaughtUpRef.current) return;
    if (!materialRef.current || !textGroupRef.current) return;

    textCaughtUpRef.current = true;

    const mat = materialRef.current;
    const group = textGroupRef.current;

    if (isLowTier) {
      mat.opacity = 1;
      mat.roughness = 0.5;
      group.position.y = 0;
      signalHeroReady();
    } else {
      gsap.fromTo(
        group.position,
        { y: -2.5 },
        { y: 0, duration: 1.2, ease: "power2.out" }
      );
      gsap.to(mat, {
        opacity: 1,
        roughness: 0.5,
        duration: 1.2,
        ease: "power2.out",
        onComplete: signalHeroReady,
      });
    }
  }, [tier, isLowTier, signalHeroReady]);

  // Safety-net: poll frequently in case a ref callback was missed, and force
  // a start well before the reveal becomes visibly slow — see the constant
  // comments above for why this window is short rather than 5s.
  useEffect(() => {
    if (tier === "pending") return;

    const fallbackTimeout = setTimeout(() => {
      if (!hasPlayedRef.current) {
        forceStartAnimation();
      }
    }, FALLBACK_ANIMATION_TIMEOUT_MS);

    safetyIntervalRef.current = setInterval(() => {
      if (hasPlayedRef.current) {
        clearInterval(safetyIntervalRef.current!);
        safetyIntervalRef.current = null;
        return;
      }
      tryStartAnimation();
    }, READINESS_POLL_INTERVAL_MS);

    return () => {
      clearTimeout(fallbackTimeout);
      if (safetyIntervalRef.current) {
        clearInterval(safetyIntervalRef.current);
        safetyIntervalRef.current = null;
      }
    };
  }, [tier, tryStartAnimation, forceStartAnimation]);

  // Belt-and-suspenders: if the 3D title still isn't up after a generous
  // grace period (font fetch stalled, a thrown render error caught by the
  // ErrorBoundary below, or any other silent failure), swap in the static
  // CSS wordmark so "talyawy" is never permanently missing from the hero.
  useEffect(() => {
    if (tier === "pending") return;

    const id = setTimeout(() => {
      if (!textGroupRef.current || !materialRef.current) {
        setShowTitleFallback(true);
        // The fallback wordmark still needs its own 600ms fade-in
        // (see the `animate-[fadeIn_...]` class below) before it's
        // actually visible — signal once that's had time to finish
        // rather than the instant it starts rendering.
        setTimeout(signalHeroReady, 650);
      }
    }, TITLE_FALLBACK_GRACE_MS);
    return () => clearTimeout(id);
  }, [tier, signalHeroReady]);

  // Cleanup the timeline on unmount
  useEffect(() => {
    return () => {
      if (timelineRef.current) {
        timelineRef.current.kill();
        timelineRef.current = null;
      }
    };
  }, []);

  // Callback for when the material is ready from HeroText
  const handleMaterialReady = useCallback(
    (mat: THREE.MeshPhysicalMaterial) => {
      materialRef.current = mat;
      tryStartAnimation();
      tryCatchUpTextReveal();
    },
    [tryStartAnimation, tryCatchUpTextReveal]
  );

  // Ref callbacks for 3D groups — called when Suspense resolves and groups mount.
  // Unlike onCreated (which fires before Suspense resolves), these fire at the
  // exact moment each group enters the scene graph.
  const waveGroupRefCallback = useCallback(
    (node: THREE.Group | null) => {
      waveGroupRef.current = node;
      if (node) tryStartAnimation();
    },
    [tryStartAnimation]
  );

  const textGroupRefCallback = useCallback(
    (node: THREE.Group | null) => {
      textGroupRef.current = node;
      if (node) {
        tryStartAnimation();
        tryCatchUpTextReveal();
      }
    },
    [tryStartAnimation, tryCatchUpTextReveal]
  );

  const handleTextRenderError = useCallback(() => {
    setShowTitleFallback(true);
    setTimeout(signalHeroReady, 650);
  }, [signalHeroReady]);

  const handleContextLost = useCallback(() => {
    setIsContextLost(true);
  }, []);

  const isWebGLDisabled = tier === "none" || isContextLost;

  // The no-WebGL fallback below is plain HTML/CSS with no opacity/fade
  // gating at all — it's fully visible the instant it renders, so there's
  // nothing to wait on before telling the loading screen it can go.
  useEffect(() => {
    if (isWebGLDisabled) signalHeroReady();
  }, [isWebGLDisabled, signalHeroReady]);

  if (tier === "pending") {
    return (
      <div
        className="relative w-full h-[100svh] overflow-hidden bg-black"
        style={{ pointerEvents: "none" }}
      />
    );
  }

  if (isWebGLDisabled) {
    return (
      <div
        className="relative w-full h-[100svh] overflow-hidden bg-black"
        style={{ pointerEvents: "none" }}
      >
        <div className="absolute top-[22vh] md:top-[25vh] right-6 md:right-8 z-10 max-w-sm md:max-w-xl text-right select-none flex flex-wrap justify-end gap-x-1.5 md:gap-x-2">
          {[
            "Creating",
            "the",
            "kind",
            "of",
            "internet",
            "worth",
            "exploring.",
          ].map((word, index) => (
            <span
              key={index}
              className="text-white font-kh-teka font-medium text-xl md:text-[22px] leading-snug md:leading-normal"
            >
              {word}
              {word === "internet" && (
                <span className="md:hidden basis-full h-0"></span>
              )}
            </span>
          ))}
        </div>
        
        {/* Cover-fit fallback wave image aligned to bottom — only mount the
            matching orientation so mobile never downloads the desktop asset. */}
        {isPortraitMobile !== null && (
          <div className="absolute inset-0">
            <Image
              src={
                isPortraitMobile
                  ? "/hero-wave-mobile.webp"
                  : "/hero-wave-fallback.webp"
              }
              alt=""
              fill
              priority
              sizes="100vw"
              className="object-cover object-bottom"
            />
          </div>
        )}

        {/* Basic CSS fallback for the text */}
        <StaticTitleWordmark />
      </div>
    );
  }

  return (
    <div
      ref={heroRef}
      className="relative w-full h-[100svh] overflow-hidden bg-black"
      style={{ pointerEvents: "none" }}
    >
      {/* Absolute overlay for the description text */}
      <div className="absolute top-[22vh] md:top-[25vh] right-6 md:right-8 z-10 max-w-sm md:max-w-xl text-right select-none flex flex-wrap justify-end gap-x-1.5 md:gap-x-2">
        {[
          "Creating",
          "the",
          "kind",
          "of",
          "internet",
          "worth",
          "exploring.",
        ].map((word, index) => (
          <span
            key={index}
            className="anim-subtext-word opacity-0 text-white font-kh-teka font-medium text-xl md:text-[22px] leading-snug md:leading-normal"
            style={!isLowTier ? { filter: "blur(10px)", willChange: "filter, opacity" } : { willChange: "opacity" }}
          >
            {word}
            {word === "internet" && (
              <span className="md:hidden basis-full h-0"></span>
            )}
          </span>
        ))}
      </div>

      <div
        ref={canvasWrapperRef}
        className="absolute inset-0 opacity-0"
        style={!isLowTier ? { filter: "blur(20px)", willChange: "filter, opacity" } : { willChange: "opacity" }}
      >
        <HeroSceneCanvas
          isHeroActive={isHeroActive}
          isLowTier={isLowTier}
          isMobile={isMobile}
          safeAreaBottom={safeAreaBottom}
          waveGroupRefCallback={waveGroupRefCallback}
          textGroupRefCallback={textGroupRefCallback}
          onMaterialReady={handleMaterialReady}
          onTextRenderError={handleTextRenderError}
          onContextLost={handleContextLost}
        />
      </div>

      {/* Resilience fallback: only ever shown if the 3D title fails to
          mount within TITLE_FALLBACK_GRACE_MS. Invisible in the normal
          success path. */}
      {showTitleFallback && (
        <StaticTitleWordmark className="opacity-0 animate-[fadeIn_0.6s_ease-out_forwards]" />
      )}
    </div>
  );
}