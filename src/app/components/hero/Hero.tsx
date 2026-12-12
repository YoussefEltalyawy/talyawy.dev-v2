"use client";

import {
  useState,
  useEffect,
  useRef,
  useCallback,
  useSyncExternalStore,
} from "react";
import { preload } from "react-dom";
import dynamic from "next/dynamic";
import Image from "next/image";
import type * as THREE from "three";
import gsap from "gsap";
import { useDeviceTier } from "@/app/hooks/useDeviceTier";
import { useIsClient, useMediaQuery } from "@/app/hooks/useMediaQuery";

// Client-split the WebGL scene so the no-WebGL path never downloads Three/R3F/Drei,
// and the initial HTML/JS parse isn't blocked on 3D libraries before tier detection.
const HeroSceneCanvas = dynamic(() => import("./HeroSceneCanvas"), {
  ssr: false,
});

// Worst-case safety net so the hero never sits invisible on a black screen if
// an asset stalls; normal self-hosted loads resolve well before this window.
const FALLBACK_ANIMATION_TIMEOUT_MS = 1200;

// If the 3D "talyawy" title still hasn't mounted after this grace period,
// fade in the static CSS wordmark so the title is never permanently missing.
const TITLE_FALLBACK_GRACE_MS = 4000;

const SUBTEXT_WORDS = [
  "Creating",
  "the",
  "kind",
  "of",
  "internet",
  "worth",
  "exploring.",
] as const;

let cachedSafeAreaBottom: number | null = null;
const noopSubscribe = () => () => {};

function measureSafeAreaBottom(): number {
  if (typeof document === "undefined" || !document.body) return 0;
  if (cachedSafeAreaBottom !== null) return cachedSafeAreaBottom;
  const div = document.createElement("div");
  div.style.paddingBottom = "env(safe-area-inset-bottom)";
  document.body.appendChild(div);
  const pb = parseFloat(window.getComputedStyle(div).paddingBottom);
  document.body.removeChild(div);
  cachedSafeAreaBottom = Number.isNaN(pb) ? 0 : pb;
  return cachedSafeAreaBottom;
}

function useSafeAreaBottom(): number {
  return useSyncExternalStore(noopSubscribe, measureSafeAreaBottom, () => 0);
}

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

function HeroSubtext({
  animated,
  isLowTier,
}: {
  animated: boolean;
  isLowTier: boolean;
}) {
  return (
    <div className="absolute top-[22vh] md:top-[25vh] right-6 md:right-8 z-10 max-w-sm md:max-w-xl text-right select-none flex flex-wrap justify-end gap-x-1.5 md:gap-x-2">
      {SUBTEXT_WORDS.map((word) => (
        <span
          key={word}
          className={`${
            animated ? "anim-subtext-word opacity-0 " : ""
          }text-white font-kh-teka font-medium text-xl md:text-[22px] leading-snug md:leading-normal`}
          style={
            animated
              ? !isLowTier
                ? { filter: "blur(10px)", willChange: "filter, opacity" }
                : { willChange: "opacity" }
              : undefined
          }
        >
          {word}
          {word === "internet" && (
            <span className="md:hidden basis-full h-0" />
          )}
        </span>
      ))}
    </div>
  );
}

export default function Hero() {
  const heroRef = useRef<HTMLDivElement>(null);
  const canvasWrapperRef = useRef<HTMLDivElement>(null);
  const waveGroupRef = useRef<THREE.Group | null>(null);
  const textGroupRef = useRef<THREE.Group | null>(null);

  const isClient = useIsClient();
  const isMobile = useMediaQuery("(max-width: 767px)");
  const isPortraitViewport = useMediaQuery(
    "(max-width: 767px) and (orientation: portrait)",
  );
  const isPortraitMobile = isClient ? isPortraitViewport : null;
  const safeAreaBottom = useSafeAreaBottom();

  const [isContextLost, setIsContextLost] = useState(false);
  const [showTitleFallback, setShowTitleFallback] = useState(false);
  const [isHeroActive, setIsHeroActive] = useState(true);
  const isHeroInViewRef = useRef(true);

  const tier = useDeviceTier();
  const isLowTier = tier === "low";
  const isWebGLDisabled = tier === "none" || isContextLost;

  const materialRef = useRef<THREE.MeshPhysicalMaterial | null>(null);
  const hasPlayedRef = useRef(false);
  const timelineRef = useRef<gsap.core.Timeline | null>(null);
  const textCaughtUpRef = useRef(false);
  const heroReadySignaledRef = useRef(false);

  const signalHeroReady = useCallback(() => {
    if (heroReadySignaledRef.current) return;
    heroReadySignaledRef.current = true;
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("hero:ready"));
    }
  }, []);

  // Pause 3D rendering when the Hero scrolls out of view or the tab is hidden.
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
      { rootMargin: "200px 0px", threshold: 0 },
    );
    io.observe(el);

    document.addEventListener("visibilitychange", syncActive);
    syncActive();

    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", syncActive);
    };
  }, [tier, isContextLost]);

  // Preload only the assets actually needed by the resolved tier & viewport.
  useEffect(() => {
    if (tier === "pending") return;
    if ((tier === "high" || tier === "low") && !isContextLost) {
      preload("/fonts/editorial.json", {
        as: "fetch",
        crossOrigin: "anonymous",
      });
    }
    if (
      (tier === "low" || tier === "none" || isContextLost) &&
      isPortraitMobile !== null
    ) {
      preload(
        isPortraitMobile
          ? "/hero-wave-mobile.webp"
          : "/hero-wave-fallback.webp",
        { as: "image" },
      );
    }
  }, [tier, isContextLost, isPortraitMobile]);

  const startReveal = useCallback(() => {
    if (hasPlayedRef.current) return;
    hasPlayedRef.current = true;

    const tl = gsap.timeline({ defaults: { ease: "power2.out" } });
    timelineRef.current = tl;

    // Step 1: Header
    if (isLowTier) {
      tl.to(".anim-header", { opacity: 1, duration: 0.8 });
      tl.fromTo(
        ".anim-header-item",
        { y: "-100%" },
        { y: "0%", duration: 0.8 },
        "<",
      );
    } else {
      tl.to(".anim-header", { opacity: 1, filter: "blur(0px)", duration: 1.2 });
      tl.fromTo(
        ".anim-header-item",
        { y: "-100%" },
        { y: "0%", duration: 1.2 },
        "<",
      );
    }

    // Step 2: Canvas wrapper (hand off from LoadingScreen as it fades in)
    if (canvasWrapperRef.current) {
      tl.to(
        canvasWrapperRef.current,
        isLowTier
          ? { opacity: 1, duration: 0.8 }
          : { opacity: 1, filter: "blur(0px)", duration: 1.5 },
        "-=0.2",
      );
      tl.call(signalHeroReady, undefined, "<");
    } else {
      signalHeroReady();
    }

    // Step 3: Wave
    if (waveGroupRef.current) {
      if (isLowTier) {
        waveGroupRef.current.position.y = 0;
      } else {
        tl.fromTo(
          waveGroupRef.current.position,
          { y: -2 },
          { y: 0, duration: 1.5 },
          "<",
        );
      }
    }

    // Step 4: 3D title material & position
    if (materialRef.current) {
      if (isLowTier) {
        materialRef.current.opacity = 1;
        materialRef.current.roughness = 0.5;
      } else {
        tl.to(
          materialRef.current,
          { opacity: 1, roughness: 0.5, duration: 1.5 },
          "-=0.5",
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
          "<",
        );
      }
    }

    if (materialRef.current && textGroupRef.current) {
      textCaughtUpRef.current = true;
    }

    // Step 5: Subtext
    tl.to(
      ".anim-subtext-word",
      isLowTier
        ? { opacity: 1, duration: 0.8 }
        : { opacity: 1, filter: "blur(0px)", duration: 1, stagger: 0.15 },
      "-=0.5",
    );
  }, [isLowTier, signalHeroReady]);

  const tryStartReveal = useCallback(() => {
    if (tier === "pending" || hasPlayedRef.current) return;
    if (
      !materialRef.current ||
      !waveGroupRef.current ||
      !textGroupRef.current ||
      !canvasWrapperRef.current
    ) {
      return;
    }
    startReveal();
  }, [tier, startReveal]);

  // If the 1.2s safety-net fired before the 3D text finished loading, reveal
  // the text as soon as its geometry and material arrive.
  const tryCatchUpTextReveal = useCallback(() => {
    if (
      tier === "pending" ||
      !hasPlayedRef.current ||
      textCaughtUpRef.current ||
      !materialRef.current ||
      !textGroupRef.current
    ) {
      return;
    }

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
        { y: 0, duration: 1.2, ease: "power2.out" },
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

  // Safety-net timeout if Suspense assets take longer than expected, plus a
  // title fallback grace period if the 3D font never mounts.
  useEffect(() => {
    if (tier === "pending") return;

    const revealTimeout = setTimeout(() => {
      if (!hasPlayedRef.current) startReveal();
    }, FALLBACK_ANIMATION_TIMEOUT_MS);

    const fallbackTimeout = setTimeout(() => {
      if (!textGroupRef.current || !materialRef.current) {
        setShowTitleFallback(true);
        setTimeout(signalHeroReady, 650);
      }
    }, TITLE_FALLBACK_GRACE_MS);

    return () => {
      clearTimeout(revealTimeout);
      clearTimeout(fallbackTimeout);
    };
  }, [tier, startReveal, signalHeroReady]);

  useEffect(() => {
    return () => {
      timelineRef.current?.kill();
      timelineRef.current = null;
    };
  }, []);

  const handleMaterialReady = useCallback(
    (mat: THREE.MeshPhysicalMaterial) => {
      materialRef.current = mat;
      tryStartReveal();
      tryCatchUpTextReveal();
    },
    [tryStartReveal, tryCatchUpTextReveal],
  );

  const waveGroupRefCallback = useCallback(
    (node: THREE.Group | null) => {
      waveGroupRef.current = node;
      if (node) tryStartReveal();
    },
    [tryStartReveal],
  );

  const textGroupRefCallback = useCallback(
    (node: THREE.Group | null) => {
      textGroupRef.current = node;
      if (node) {
        tryStartReveal();
        tryCatchUpTextReveal();
      }
    },
    [tryStartReveal, tryCatchUpTextReveal],
  );

  const handleTextRenderError = useCallback(() => {
    setShowTitleFallback(true);
    setTimeout(signalHeroReady, 650);
  }, [signalHeroReady]);

  const handleContextLost = useCallback(() => {
    setIsContextLost(true);
  }, []);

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
        <HeroSubtext animated={false} isLowTier />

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
      <HeroSubtext animated isLowTier={isLowTier} />

      <div
        ref={canvasWrapperRef}
        className="absolute inset-0 opacity-0"
        style={
          !isLowTier
            ? { filter: "blur(20px)", willChange: "filter, opacity" }
            : { willChange: "opacity" }
        }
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

      {showTitleFallback && (
        <StaticTitleWordmark className="opacity-0 animate-[fadeIn_0.6s_ease-out_forwards]" />
      )}
    </div>
  );
}
