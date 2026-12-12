"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { EffectComposer, Bloom } from "@react-three/postprocessing";
import "./DitherMaterial";
import { useDeviceTier } from "@/app/hooks/useDeviceTier";

const DITHER_COLORS: [string, string, string, string] = [
  "#111b11",
  "#2e422e",
  "#3f6856",
  "#8adaaa",
];

/** Sets the Three.js scene background so bloom has a solid base (no alpha artifacts). */
function SceneBg() {
  const { scene } = useThree();
  useEffect(() => {
    scene.background = new THREE.Color("#111b11");
    return () => { scene.background = null; };
  }, [scene]);
  return null;
}

function DitherPlane({
  video,
  ready,
  mouseRef,
}: {
  video: HTMLVideoElement;
  ready: boolean;
  mouseRef: React.RefObject<THREE.Vector2>;
}) {
  const { size } = useThree();
  const materialRef = useRef<THREE.ShaderMaterial | null>(null);
  const tier = useDeviceTier();
  const smoothMouse = useRef(new THREE.Vector2(-1, -1));

  const texture = useMemo(() => {
    const tex = new THREE.VideoTexture(video);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    return tex;
  }, [video]);

  useEffect(() => {
    return () => {
      texture.dispose();
    };
  }, [texture]);

  const videoResolution = useMemo(
    () => new THREE.Vector2(video.videoWidth || 16, video.videoHeight || 9),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [video, ready]
  );

  const pixelation = tier === "low" ? 4 : 3;

  useFrame(() => {
    if (materialRef.current) {
      materialRef.current.uniforms.uResolution.value.set(
        size.width,
        size.height
      );
      // Smoothly lerp mouse position for a fluid cursor glow
      const target = mouseRef.current ?? new THREE.Vector2(-1, -1);
      smoothMouse.current.lerp(target, 0.08);
      materialRef.current.uniforms.uMouse.value.copy(smoothMouse.current);
    }
  });

  const colors = useMemo(
    () => DITHER_COLORS.map((c) => new THREE.Color(c)),
    []
  );

  return (
    <mesh scale={[size.width, size.height, 1]}>
      <planeGeometry args={[1, 1]} />
      <ditherMaterial
        ref={materialRef}
        uMap={texture}
        uVideoResolution={videoResolution}
        uPixelation={pixelation}
        uOpacity={ready ? 1 : 0}
        uColors={colors}
      />
    </mesh>
  );
}

export default function DitherHandCanvas({
  className = "",
  videoSrc = "/contact-hands-reaching.mp4",
}: {
  className?: string;
  videoSrc?: string;
}) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const mobileVideoRef = useRef<HTMLVideoElement | null>(null);
  const mouseUvRef = useRef(new THREE.Vector2(-1, -1));
  
  const tier = useDeviceTier();
  
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const [ready, setReady] = useState(false);
  const [isCanvasActive, setIsCanvasActive] = useState(false);
  const isVisibleRef = useRef(false);
  const isCanvasNearRef = useRef(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  
  // Shader is a "cursor device" luxury (desktop/laptop with a real mouse).
  // Anything without a fine pointer + hover support — phones, tablets
  // (including large tablets that report a desktop-like viewport width) —
  // always gets the lightweight video instead, since the shader is what
  // fails/crashes on those GPUs. This is a hardware/input capability check,
  // not a screen-size check, so it doesn't misfire on big tablets.
  const [isMobileOrTablet, setIsMobileOrTablet] = useState<boolean | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    const mq = window.matchMedia("(hover: hover) and (pointer: fine)");
    const update = () => setIsMobileOrTablet(!mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  const canResolveMode = mounted && isMobileOrTablet !== null && tier !== "pending";
  const showFallbackVideo =
    tier === "low" || tier === "none" || isMobileOrTablet === true;

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  // Create + own the <video> element manually so we control exactly when
  // it plays (paused off-screen / hidden tab / reduced-motion) for desktop.
  // Wait until both pointer capability and GPU tier have resolved so low/none
  // tier desktops never fetch the desktop video alongside the fallback video.
  useEffect(() => {
    if (!canResolveMode || showFallbackVideo) return;

    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let retryCount = 0;
    const MAX_RETRIES = 3;

    const el = document.createElement("video");
    el.muted = true;
    el.loop = false;
    el.playsInline = true;
    el.preload = "auto";
    // Same-origin asset — no CORS mode needed, and requesting one here
    // risked a separate, uncached fetch (and the odd silent failure)
    // depending on how the file was previously requested/cached.
    videoRef.current = el;

    // Some browsers (notably Safari) are unreliable about firing load
    // events, or even fetching the resource at all, for a <video>
    // that's never actually attached to the document — so it's kept in
    // the DOM (visually hidden) instead of purely in memory.
    el.style.position = "fixed";
    el.style.width = "0";
    el.style.height = "0";
    el.style.opacity = "0";
    el.style.pointerEvents = "none";
    document.body.appendChild(el);

    const handleLoaded = () => {
      if (cancelled) return;
      setVideo(el);
      setReady(true);
    };

    const attemptLoad = () => {
      el.src = videoSrc;
      el.load();
    };

    const handleError = () => {
      if (cancelled) return;
      // A single failed request (a network hiccup, a mid-flight
      // navigation, a cold CDN edge) used to be swallowed permanently,
      // leaving the section blank for the rest of the session. Retry a
      // few times with a short backoff before actually giving up.
      if (retryCount >= MAX_RETRIES) return;
      retryCount += 1;
      retryTimer = setTimeout(attemptLoad, 500 * retryCount);
    };

    el.addEventListener("loadeddata", handleLoaded);
    el.addEventListener("canplaythrough", handleLoaded);
    el.addEventListener("error", handleError);

    attemptLoad();

    // If video is already cached/loaded, readyState will be >= 2 (HAVE_CURRENT_DATA)
    if (el.readyState >= 2) {
      handleLoaded();
    }

    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
      el.removeEventListener("loadeddata", handleLoaded);
      el.removeEventListener("canplaythrough", handleLoaded);
      el.removeEventListener("error", handleError);
      el.pause();
      el.src = "";
      el.remove();
      videoRef.current = null;
      setVideo(null);
      setReady(false);
    };
  }, [videoSrc, canResolveMode, showFallbackVideo]);

  // Pause/play based on viewport visibility + tab visibility + reduced motion,
  // and gate the WebGL Canvas frameloop so it renders nothing when offscreen
  // or when the tab is hidden.
  useEffect(() => {
    if (!canResolveMode || !wrapperRef.current) return;

    const syncPlayback = () => {
      const el = showFallbackVideo ? mobileVideoRef.current : videoRef.current;
      if (!el) return;
      const shouldPlay =
        isVisibleRef.current && !document.hidden && !reducedMotion;
      if (shouldPlay) {
        el.play().catch(() => {
          // Autoplay can be rejected by the browser (e.g. no user gesture
          // yet) — playback will simply retry on the next sync.
        });
      } else {
        el.pause();
      }
    };

    const syncCanvas = () => {
      setIsCanvasActive(isCanvasNearRef.current && !document.hidden);
    };

    const io = new IntersectionObserver(
      ([entry]) => {
        isVisibleRef.current = entry.isIntersecting;
        syncPlayback();
      },
      { threshold: 0.05 }
    );
    io.observe(wrapperRef.current);

    const canvasIo = new IntersectionObserver(
      ([entry]) => {
        isCanvasNearRef.current = entry.isIntersecting;
        syncCanvas();
      },
      { rootMargin: "150px 0px", threshold: 0 }
    );
    canvasIo.observe(wrapperRef.current);

    const handleVisibility = () => {
      syncPlayback();
      syncCanvas();
    };
    document.addEventListener("visibilitychange", handleVisibility);

    // Reduced-motion / video-ready changes also need a resync.
    syncPlayback();
    syncCanvas();

    return () => {
      io.disconnect();
      canvasIo.disconnect();
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [video, ready, reducedMotion, showFallbackVideo, canResolveMode]);

  // Track mouse globally to bypass pointer-events blocking from sibling overlays (like the content div).
  useEffect(() => {
    if (!canResolveMode || showFallbackVideo) return;

    const handleGlobalMove = (e: MouseEvent) => {
      if (!isVisibleRef.current) return;
      const rect = wrapperRef.current?.getBoundingClientRect();
      if (!rect) return;
      
      const rawX = e.clientX - rect.left;
      const rawY = e.clientY - rect.top;
      
      const x = rawX / rect.width;
      // Invert Y because WebGL UV space starts at bottom-left (0,0)
      const y = 1.0 - (rawY / rect.height);
      
      // If mouse is within the bounding box of the canvas (with a small buffer)
      if (x >= -0.05 && x <= 1.05 && y >= -0.05 && y <= 1.05) {
        mouseUvRef.current.set(x, y);
      } else {
        mouseUvRef.current.set(-1, -1);
      }
    };

    window.addEventListener("mousemove", handleGlobalMove, { passive: true });
    return () => {
      window.removeEventListener("mousemove", handleGlobalMove);
    };
  }, [canResolveMode, showFallbackVideo]);

  if (!canResolveMode) {
    return <div ref={wrapperRef} className={className || "relative"} aria-hidden />;
  }

  return (
    <div
      ref={wrapperRef}
      className={`${className || "relative"} ${showFallbackVideo ? "flex items-center justify-center" : ""}`}
      style={{
        opacity: showFallbackVideo ? 1 : (ready ? 1 : 0),
        transition: showFallbackVideo ? "none" : "opacity 900ms ease",
      }}
      aria-hidden
    >
      {showFallbackVideo ? (
        <video
          ref={mobileVideoRef}
          src="/contact-hands-reaching-mobile.mp4"
          muted
          playsInline
          loop={false}
          preload="auto"
          onLoadedData={() => setReady(true)}
          onError={(e) => {
            const el = e.currentTarget;
            const retries = Number(el.dataset.retries || "0");
            if (retries >= 3) return;
            el.dataset.retries = String(retries + 1);
            setTimeout(() => el.load(), 500 * (retries + 1));
          }}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "contain",
            mixBlendMode: "screen",
          }}
        />
      ) : (
        video && (
          <Canvas
            frameloop={isCanvasActive ? "always" : "never"}
            orthographic
            camera={{ position: [0, 0, 10], zoom: 1 }}
            dpr={[1, 1.5]}
            gl={{ 
              antialias: false, 
              alpha: false, 
              powerPreference: "low-power",
              toneMapping: THREE.NoToneMapping
            }}
            style={{ pointerEvents: "none" }}
          >
            <SceneBg />
            <DitherPlane video={video} ready={ready} mouseRef={mouseUvRef} />
            <EffectComposer>
              <Bloom
                intensity={0.8}
                luminanceThreshold={0.4}
                luminanceSmoothing={0.7}
                radius={0.85}
                mipmapBlur
              />
            </EffectComposer>
          </Canvas>
        )
      )}
    </div>
  );
}
