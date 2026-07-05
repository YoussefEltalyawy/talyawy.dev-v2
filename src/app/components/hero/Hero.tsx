"use client";

import { Canvas, useThree } from "@react-three/fiber";
import { Suspense, useState, useEffect, useRef, useCallback } from "react";
import { ShaderGradient } from "@shadergradient/react";
import { useTexture } from "@react-three/drei";
import LiquidGlassText from "./HeroText";
import { ensureShaderGradientCompat } from "./shadergradient-compat";
import { useDeviceTier } from "@/app/hooks/useDeviceTier";

import * as THREE from "three";
import gsap from "gsap";


ensureShaderGradientCompat();

// Low-tier stand-in for the animated ShaderGradient wave. The glass text's
// MeshTransmissionMaterial renders by sampling whatever is behind it in the
// scene — with nothing there (e.g. an <img> sitting outside the canvas) it
// has nothing to refract and comes out invisible. This gives it the same
// static wave artwork as a real, in-scene textured plane so the FBO capture
// has something to show through, without ever running the expensive
// per-pixel water shader that was crashing weak GPUs.
function StaticWaveBackdrop() {
  const texture = useTexture("/hero-wave-fallback.png");
  const viewport = useThree((state) => state.viewport);

  useEffect(() => {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
  }, [texture]);

  // Cover-fit the plane to the viewport, like CSS object-fit: cover, using
  // the fallback PNG's real aspect ratio (1280x720) instead of stretching it.
  // Divided by 2.5 to cancel out the parent wave-group's scale={[2.5,2.5,2.5]}
  // (shared with the ShaderGradient branch) so this ends up viewport-sized
  // rather than 2.5x too large.
  const imageAspect = 1280 / 720;
  const screenAspect = viewport.width / viewport.height;
  const GROUP_SCALE = 2.5;
  const [planeWidth, planeHeight] =
    screenAspect > imageAspect
      ? [viewport.width, viewport.width / imageAspect]
      : [viewport.height * imageAspect, viewport.height];

  // Scale up slightly to ensure no edges show on weird aspect ratios like tablet portrait
  const EXTRA_SCALE = 1.15;
  const scaledWidth = planeWidth * EXTRA_SCALE;
  const scaledHeight = planeHeight * EXTRA_SCALE;

  // Align the bottom of the plane with the bottom of the viewport so the wave is always at the bottom
  const yPos = (scaledHeight - viewport.height) / 2;

  return (
    <mesh
      position={[0, yPos, -1.5 / GROUP_SCALE]}
      scale={[scaledWidth / GROUP_SCALE, scaledHeight / GROUP_SCALE, 1]}
    >
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial map={texture} toneMapped={false} />
    </mesh>
  );
}

export default function Hero() {
  const canvasWrapperRef = useRef<HTMLDivElement>(null);
  const waveGroupRef = useRef<THREE.Group | null>(null);
  const textGroupRef = useRef<THREE.Group | null>(null);
  const [isMobile, setIsMobile] = useState(false);
  const [safeAreaBottom, setSafeAreaBottom] = useState(0);
  const [isContextLost, setIsContextLost] = useState(false);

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
  const materialRef = useRef<THREE.Material | null>(null);
  const hasPlayedRef = useRef(false);
  const timelineRef = useRef<gsap.core.Timeline | null>(null);
  const safetyIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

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
        // @ts-ignore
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
          { y: -1 },
          { y: 0, duration: 1.5 },
          "<"
        );
      }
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
  }, [isLowTier]);

  const tryStartAnimation = useCallback(() => {
    // Guard: only fire once, and only when every piece is ready
    if (hasPlayedRef.current) return;
    if (
      !materialRef.current ||
      !waveGroupRef.current ||
      !textGroupRef.current ||
      !canvasWrapperRef.current
    )
      return;

    forceStartAnimation();
  }, [forceStartAnimation]);

  // Safety-net: poll every 500ms in case a ref callback was missed.
  // Force start after 5 seconds to ensure the site never gets stuck on a black screen.
  useEffect(() => {
    const fallbackTimeout = setTimeout(() => {
      if (!hasPlayedRef.current) {
        console.warn("Hero animation timeout reached. Forcing animation start.");
        forceStartAnimation();
      }
    }, 5000);

    safetyIntervalRef.current = setInterval(() => {
      if (hasPlayedRef.current) {
        clearInterval(safetyIntervalRef.current!);
        safetyIntervalRef.current = null;
        return;
      }
      tryStartAnimation();
    }, 500);

    return () => {
      clearTimeout(fallbackTimeout);
      if (safetyIntervalRef.current) {
        clearInterval(safetyIntervalRef.current);
        safetyIntervalRef.current = null;
      }
    };
  }, [tryStartAnimation, forceStartAnimation]);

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
    (mat: THREE.Material) => {
      materialRef.current = mat;
      tryStartAnimation();
    },
    [tryStartAnimation]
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
      if (node) tryStartAnimation();
    },
    [tryStartAnimation]
  );

  const isWebGLDisabled = tier === "none" || isContextLost;

  if (isWebGLDisabled) {
    return (
      <div
        className="absolute inset-0 overflow-hidden bg-black"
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
        
        {/* Cover-fit fallback wave image aligned to bottom */}
        <img
          src="/hero-wave-fallback.png"
          className="absolute inset-0 w-full h-full object-cover object-bottom"
          alt=""
        />
        
        {/* Basic CSS fallback for the text */}
        <div className="absolute inset-0 flex items-end justify-center pb-[10vh]">
          <h1 className="text-[#c8d8d8] text-[23vw] leading-none opacity-90 tracking-tighter" style={{ fontFamily: "Editorial New, serif" }}>
            talyawy
          </h1>
        </div>
      </div>
    );
  }

  return (
    <div
      className="relative w-full h-screen overflow-hidden bg-black"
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
          frameloop={isLowTier ? "demand" : "always"}
          onCreated={({ gl }) => {
            gl.domElement.addEventListener("webglcontextlost", (e) => {
              e.preventDefault();
              setIsContextLost(true);
            });
          }}
          style={{ pointerEvents: "none" }}
          dpr={[1, 2]}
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
                  // @ts-ignore
                  fov={40}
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
            <group
              ref={textGroupRefCallback}
              position={isLowTier ? [0, 0, 0] : [0, -1, 0]}
            >
              <LiquidGlassText
                text="talyawy"
                safeAreaPixels={safeAreaBottom}
                onMaterialReady={handleMaterialReady}
                isLowTier={isLowTier}
              />
            </group>
          </Suspense>

          <ambientLight intensity={0.4} />
          <directionalLight position={[5, 5, 5]} intensity={0.35} />
          <directionalLight position={[-3, 2, -4]} intensity={0.15} />
        </Canvas>
      </div>
    </div>
  );
}