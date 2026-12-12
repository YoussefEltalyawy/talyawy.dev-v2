"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useLayoutEffect, useRef } from "react";
import dynamic from "next/dynamic";
import { useTexture } from "@react-three/drei";
import * as THREE from "three";
import LiquidGlassText from "./HeroText";
import { ErrorBoundary } from "@/app/components/ErrorBoundary";

// Keep @shadergradient/react (and camera-controls) out of the low-tier bundle.
const HeroShaderWave = dynamic(() => import("./HeroShaderWave"), {
  ssr: false,
});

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
  const textureUrl = isPortraitMobile
    ? "/hero-wave-mobile.webp"
    : "/hero-wave-fallback.webp";
  const texture = useTexture(textureUrl);

  useEffect(() => {
    if (texture) {
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.needsUpdate = true;
    }
  }, [texture]);

  const GROUP_SCALE = 2.5;
  const zPosLocal = -1.5 / GROUP_SCALE;
  const worldZ = zPosLocal * GROUP_SCALE; // -1.5

  const cameraZ = camera.position.z;
  const distanceRatio = (cameraZ - worldZ) / cameraZ;

  const currentVw = viewport.width * distanceRatio;
  const currentVh = viewport.height * distanceRatio;

  const image = texture.image as { width?: number; height?: number } | undefined;
  const imageAspect =
    image?.width && image?.height
      ? image.width / image.height
      : isPortraitMobile
        ? 9 / 16
        : 1280 / 720;
  const screenAspect = currentVw / currentVh;

  let planeWidth: number;
  let planeHeight: number;

  if (isPortraitMobile) {
    planeWidth = currentVw;
    planeHeight = currentVw / imageAspect;
  } else {
    [planeWidth, planeHeight] =
      screenAspect > imageAspect
        ? [currentVw, currentVw / imageAspect]
        : [currentVh * imageAspect, currentVh];
  }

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

export type HeroSceneCanvasProps = {
  isHeroActive: boolean;
  isLowTier: boolean;
  isMobile: boolean;
  safeAreaBottom: number;
  waveGroupRefCallback: (node: THREE.Group | null) => void;
  textGroupRefCallback: (node: THREE.Group | null) => void;
  onMaterialReady: (mat: THREE.MeshPhysicalMaterial) => void;
  onTextRenderError: () => void;
  onContextLost: () => void;
};

export default function HeroSceneCanvas({
  isHeroActive,
  isLowTier,
  isMobile,
  safeAreaBottom,
  waveGroupRefCallback,
  textGroupRefCallback,
  onMaterialReady,
  onTextRenderError,
  onContextLost,
}: HeroSceneCanvasProps) {
  return (
    <Canvas
      frameloop={!isHeroActive ? "never" : isLowTier ? "demand" : "always"}
      onCreated={({ gl }) => {
        gl.domElement.addEventListener("webglcontextlost", (e) => {
          e.preventDefault();
          onContextLost();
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
            <HeroShaderWave isMobile={isMobile} />
          )}
        </group>
      </Suspense>

      <Suspense fallback={null}>
        <ErrorBoundary fallback={null} onError={onTextRenderError}>
          <group
            ref={textGroupRefCallback}
            position={isLowTier ? [0, 0, 0] : [0, -2.5, 0]}
          >
            <LiquidGlassText
              text="talyawy"
              safeAreaPixels={safeAreaBottom}
              onMaterialReady={onMaterialReady}
              isLowTier={isLowTier}
            />
          </group>
        </ErrorBoundary>
      </Suspense>

      <ambientLight intensity={0.4} />
      <directionalLight position={[5, 5, 5]} intensity={0.35} />
      <directionalLight position={[-3, 2, -4]} intensity={0.15} />
    </Canvas>
  );
}
