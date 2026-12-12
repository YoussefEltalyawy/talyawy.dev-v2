"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Suspense, useState, useEffect, useLayoutEffect, useRef, useCallback } from "react";
import { preload } from "react-dom";
import Image from "next/image";
import { ShaderGradient } from "@shadergradient/react";
import { useTexture } from "@react-three/drei";
import LiquidGlassText from "./HeroText";
import { ensureShaderGradientCompat } from "./shadergradient-compat";
import { useDeviceTier } from "@/app/hooks/useDeviceTier";
import { ErrorBoundary } from "@/app/components/ErrorBoundary";

import * as THREE from "three";
import gsap from "gsap";

// The very first paint of this section is what the browser measures for
// Largest Contentful Paint, so the two assets the WebGL text/wave need are
// hinted as early as possible. Calling react-dom's `preload` during render
// (rather than in an effect) lets Next.js flush the resulting
// <link rel="preload"> into the streamed HTML <head>, well before hydration.
function preloadHeroAssets() {
  preload("/fonts/editorial.json", { as: "fetch", crossOrigin: "anonymous" });
  preload("/hero-wave-fallback.webp", { as: "image" });
  preload("/hero-wave-mobile.webp", { as: "image" });
}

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

ensureShaderGradientCompat();

// Low-tier stand-in for the animated ShaderGradient wave. The glass text's
// MeshTransmissionMaterial renders by sampling whatever is behind it in the
// scene — with nothing there (e.g. an <img> sitting outside the canvas) it
// has nothing to refract and comes out invisible. This gives it the same
// static wave artwork as a real, in-scene textured plane so the FBO capture
// has something to show through, without ever running the expensive
// per-pixel water shader that was crashing weak GPUs.
function StaticWaveBackdrop() {
  const { viewport, camera, size } = useThree();
  const isPortraitMobile = size.width < 768 && size.height > size.width;
  const textureUrl = isPortraitMobile ? "/hero-wave-mobile.webp" : "/hero-wave-fallback.webp";
  const texture = useTexture(textureUrl);

  useEffect(() => {
    if (texture) {
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.needsUpdate = true;
    }
  }, [texture]);

  // The group scale is [2.5, 2.5, 2.5]
  const GROUP_SCALE = 2.5;
  const zPosLocal = -1.5 / GROUP_SCALE;
  const worldZ = zPosLocal * GROUP_SCALE; // -1.5

  // Calculate the actual viewport dimensions at the plane's Z-depth 
  // to ensure edge-to-edge coverage despite perspective scaling
  const cameraZ = camera.position.z;
  const distanceRatio = (cameraZ - worldZ) / cameraZ;
  
  const currentVw = viewport.width * distanceRatio;
  const currentVh = viewport.height * distanceRatio;

  const image = texture.image as any;
  const imageAspect = image?.width && image?.height ? (image.width / image.height) : (isPortraitMobile ? 9/16 : 1280/720);
  const screenAspect = currentVw / currentVh;

  // On mobile portrait, use contain-width fitting.
  // Tablets and desktops, and mobile landscape keep cover-fit.
  let planeWidth: number;
  let planeHeight: number;

  if (isPortraitMobile) {
    // Contain-width: fill the screen width, let height follow naturally
    planeWidth = currentVw;
    planeHeight = currentVw / imageAspect;
  } else {
    // Cover-fit: fill the entire viewport, crop the excess
    [planeWidth, planeHeight] =
      screenAspect > imageAspect
        ? [currentVw, currentVw / imageAspect]
        : [currentVh * imageAspect, currentVh];
  }

  // Align the bottom of the plane with the bottom of the viewport at this depth,
  // then nudge it down a touch more on mobile portrait so the wave anchors lower.
  const mobileYNudge = isPortraitMobile ? -0.02 : 0;
  const yPosLocal = (planeHeight - currentVh) / 2 / GROUP_SCALE + mobileYNudge;

  return (
    <mesh
      position={[0, yPosLocal, zPosLocal]}
      scale={[planeWidth / GROUP_SCALE, planeHeight / GROUP_SCALE, 1]}
    >
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial map={texture} toneMapped={false} />
    </mesh>
  );
}

// R3F resets clock.elapsedTime to 0 whenever `frameloop` switches between
// "always" and "never". Track the last elapsed time while active and restore
// it on resume so shader animations keep their phase across offscreen pauses.
function PreserveClockOnFrameloop({ active }: { active: boolean }) {
  const get = useThree((state) => state.get);
  const savedElapsedRef = useRef(0);
  const wasActiveRef = useRef(active);

  useFrame(({ clock: frameClock }) => {
    savedElapsedRef.current = frameClock.elapsedTime;
  });

  useLayoutEffect(() => {
    if (!wasActiveRef.current && active && savedElapsedRef.current > 0) {
      get().clock.elapsedTime = savedElapsedRef.current;
    }
    wasActiveRef.current = active;
  }, [active, get]);

  return null;
}

// Static CSS title used both for the fully-WebGL-disabled path and as the
// resilience fallback when the 3D text fails to mount in time. Kept as its
// own component so both call sites stay pixel-identical.
function StaticTitleWordmark({ className = "" }: { className?: string }) {
  return (
    <div
      className={`absolute inset-0 flex items-end justify-center pb-[10vh] pointer-events-none ${className}`}
    >
      <h1 className="font-editorial text-[#c8d8d8] text-[23vw] leading-none opacity-90 tracking-tighter">
        talyawy
      </h1>
    </div>
  );
}

export default function Hero() {
  preloadHeroAssets();

  const heroRef = useRef<HTMLDivElement>(null);
  const canvasWrapperRef = useRef<HTMLDivElement>(null);
  const waveGroupRef = useRef<THREE.Group | null>(null);
  const textGroupRef = useRef<THREE.Group | null>(null);
  const [isMobile, setIsMobile] = useState(false);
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
    const handleResize = () => setIsMobile(window.innerWidth < 768);
    handleResize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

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
        
        {/* Cover-fit fallback wave images aligned to bottom */}
        {/* Landscape / Desktop fallback */}
        <div className="absolute inset-0 hidden md:block landscape:block">
          <Image
            src="/hero-wave-fallback.webp"
            alt=""
            fill
            priority
            sizes="100vw"
            className="object-cover object-bottom"
          />
        </div>

        {/* Mobile Portrait fallback */}
        <div className="absolute inset-0 block md:hidden landscape:hidden">
          <Image
            src="/hero-wave-mobile.webp"
            alt=""
            fill
            priority
            sizes="100vw"
            className="object-cover object-bottom"
          />
        </div>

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
        <Canvas
          frameloop={!isHeroActive ? "never" : isLowTier ? "demand" : "always"}
          onCreated={({ gl }) => {
            gl.domElement.addEventListener("webglcontextlost", (e) => {
              e.preventDefault();
              setIsContextLost(true);
            });
          }}
          style={{ pointerEvents: "none" }}
          dpr={isMobile ? [1, 1.5] : [1, 2]}
          camera={{
            position: [0, 0, 3.8],
            fov: 45,
            near: 0.01,
            far: 1000,
          }}
          gl={{
            antialias: true,
            alpha: true,
            localClippingEnabled: true,
            powerPreference: "high-performance",
            toneMapping: THREE.NeutralToneMapping,
            toneMappingExposure: 1.5,
          }}
        >
          <PreserveClockOnFrameloop active={isHeroActive} />
          <ambientLight intensity={1.5} />
          <directionalLight position={[10, 10, 5]} intensity={2.5} />
          <directionalLight position={[-10, -10, -5]} intensity={1} />
          <pointLight position={[0, 5, 5]} intensity={2} />

          <Suspense fallback={null}>
            <group
              ref={waveGroupRefCallback}
              scale={[2.5, 2.5, 2.5]}
              position={isLowTier ? [0, 0, 0] : [0, -2, 0]}
            >
              {isLowTier ? (
                <StaticWaveBackdrop />
              ) : (
                <ShaderGradient
                  control="props"
                  animate="on"
                  brightness={0.4}
                  cAzimuthAngle={180}
                  cDistance={3.8}
                  cPolarAngle={80}
                  cameraZoom={1}
                  color1="#13906f"
                  color2="#487548"
                  color3="#000000"
                  envPreset="city"
                  {...({ fov: 40 } as any)}
                  grain="on"
                  lightType="3d"
                  pixelDensity={1}
                  positionX={0}
                  positionY={isMobile ? -5.2 : -4.6}
                  positionZ={0}
                  reflection={0.1}
                  rotationX={50}
                  rotationY={0}
                  rotationZ={0}
                  type="waterPlane"
                  uAmplitude={0}
                  uDensity={1.5}
                  uFrequency={0}
                  uSpeed={0.3}
                  uStrength={1}
                  uTime={8}
                  wireframe={false}
                />
              )}
            </group>
          </Suspense>

          <Suspense fallback={null}>
            <ErrorBoundary fallback={null} onError={handleTextRenderError}>
              <group
                ref={textGroupRefCallback}
                position={isLowTier ? [0, 0, 0] : [0, -2.5, 0]}
              >
                <LiquidGlassText
                  text="talyawy"
                  safeAreaPixels={safeAreaBottom}
                  onMaterialReady={handleMaterialReady}
                  isLowTier={isLowTier}
                />
              </group>
            </ErrorBoundary>
          </Suspense>

          <ambientLight intensity={0.4} />
          <directionalLight position={[5, 5, 5]} intensity={0.35} />
          <directionalLight position={[-3, 2, -4]} intensity={0.15} />
        </Canvas>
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