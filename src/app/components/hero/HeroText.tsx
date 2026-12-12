"use client";

import { MeshTransmissionMaterial, Text3D } from "@react-three/drei";
import { useThree } from "@react-three/fiber";

import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";

type Props = {
  text?: string;
  safeAreaPixels?: number;
  onMaterialReady?: (material: THREE.MeshPhysicalMaterial) => void;
  isLowTier?: boolean;
};

export default function LiquidGlassText({
  text = "talyawy",
  safeAreaPixels = 0,
  onMaterialReady,
  isLowTier = false,
}: Props) {
  const liveViewport = useThree((state) => state.viewport);
  const liveSize = useThree((state) => state.size);
  const camera = useThree((state) => state.camera);
  const invalidate = useThree((state) => state.invalidate);

  // Mobile browsers (iOS Safari, Chrome for Android) show/hide their
  // address bar *while the page scrolls*, which changes the actual
  // rendered viewport/canvas size for a moment even though the CSS
  // layout (100svh) is designed to stay put. R3F recomputes `viewport`
  // and `size` from that live rendered size on every one of those
  // events, and since this text's Y position is derived directly from
  // them, using the live values here made the text visibly jump
  // mid-scroll. Instead we only accept a new size once it's held steady
  // for a short beat, so a toggle-then-settle from the browser chrome
  // never produces a snap — a genuine resize (rotation, real window
  // resize) still lands, just ~200ms later, which reads as instant.
  const [viewport, setViewport] = useState({
    width: liveViewport.width,
    height: liveViewport.height,
  });
  const [size, setSize] = useState({ height: liveSize.height });
  const pendingRef = useRef({ viewport, size });
  useEffect(() => {
    pendingRef.current = {
      viewport: { width: liveViewport.width, height: liveViewport.height },
      size: { height: liveSize.height },
    };
    const id = setTimeout(() => {
      setViewport(pendingRef.current.viewport);
      setSize(pendingRef.current.size);
    }, 220);
    return () => clearTimeout(id);
  }, [liveViewport.width, liveViewport.height, liveSize.height]);

  // Keep at least 4% horizontal breathing room on each side so the first and
  // last glyphs never clip at the viewport edge on any aspect ratio.
  const MAX_VIEWPORT_WIDTH_RATIO = 0.92;

  // Scale the text to fit the viewport proportionally
  const targetScale = Math.min(
    viewport.width * 0.2,
    viewport.height * 0.43,
    1.29,
  );
  const bevelSize = Math.min(0.01, targetScale * 0.012);

  // Convert the exact pixel height of the Safari pill into 3D world units.
  const safeGapWorld =
    size.height > 0 ? (safeAreaPixels / size.height) * viewport.height : 0;

  // Keep the bottom edge firmly near the visual bottom of the screen, lifted up exactly past the pill.
  const textHalfHeight = targetScale * 0.4;
  const baseOffset = 0.35;
  const yPos = -viewport.height / 2 + baseOffset + textHalfHeight + safeGapWorld;

  // Clipping plane for the "invisible line" reveal
  const clipPlane = useMemo(
    () => new THREE.Plane(new THREE.Vector3(0, 1, 0), 0),
    [],
  );

  useEffect(() => {
    // We place the clipping plane relative to the text's final position.
    // The text's bottom edge is roughly at yPos - targetScale * 0.5.
    // By placing the plane at yPos - targetScale * 0.85, it sits comfortably below the text
    // (and its refraction bleeding) so no line is visible once the animation finishes.
    // During the animation, the text starts at y = -1, pushing it well below this plane.
    clipPlane.constant = -(yPos - targetScale * 0.85);
  }, [yPos, targetScale, clipPlane]);

  return (
    <Text3D
      font="/fonts/editorial.json"
      size={targetScale}
      height={targetScale * 0.005}
      curveSegments={isLowTier ? 8 : 32}
      bevelEnabled
      bevelSize={bevelSize}
      bevelThickness={bevelSize}
      bevelSegments={isLowTier ? 3 : 12}
      letterSpacing={-0.02}
      position={[0, yPos, 0]}
      rotation={isLowTier ? [0, 0, 0] : [0, Math.PI, 0]}
      onUpdate={(self) => {
        // Native, instant centering directly on the geometry.
        // This permanently prevents any resizing glitches caused by wrapper components!
        self.geometry.center();
        self.geometry.computeBoundingBox();
        const box = self.geometry.boundingBox;
        if (box) {
          const meshWidth = box.max.x - box.min.x;
          const frontZ = Math.max(Math.abs(box.min.z), Math.abs(box.max.z));
          const cameraZ = camera.position.z;
          const frustumWidthAtFront =
            cameraZ > frontZ
              ? viewport.width * ((cameraZ - frontZ) / cameraZ)
              : viewport.width;
          const maxAllowedWidth = frustumWidthAtFront * MAX_VIEWPORT_WIDTH_RATIO;
          const fitScale =
            meshWidth > maxAllowedWidth && meshWidth > 0
              ? maxAllowedWidth / meshWidth
              : 1;
          self.scale.setScalar(fitScale);
        }
        invalidate();
      }}
    >
      {text}

      {isLowTier ? (
        <meshPhysicalMaterial
          ref={(mat: THREE.MeshPhysicalMaterial | null) => {
            if (mat && onMaterialReady) onMaterialReady(mat);
          }}
          color="#c8d8d8"
          transmission={1}
          thickness={0.5}
          roughness={0.15}
          ior={1.8}
          clearcoat={1}
          clearcoatRoughness={0}
          metalness={0}
        />
      ) : (
        <MeshTransmissionMaterial
          ref={(mat) => {
            // drei declares this ref as its JSX-attributes shape rather than
            // the real MeshTransmissionMaterialImpl instance (which extends
            // THREE.MeshPhysicalMaterial at runtime) — cast explicitly
            // instead of typing the param as `any`.
            if (mat && onMaterialReady) {
              onMaterialReady(mat as unknown as THREE.MeshPhysicalMaterial);
            }
          }}
          clippingPlanes={[clipPlane]}
          color="#c8d8d8"
          metalness={0}
          roughness={1} /* Start fully rough/blurred for the animation if not low tier */
          transparent={true}
          opacity={0} /* Start invisible if not low tier */
          ior={1.8}
          thickness={0.55}
          reflectivity={0.45}
          chromaticAberration={0.03}
          clearcoat={1}
          clearcoatRoughness={0}
          iridescence={0.35}
          iridescenceIOR={0.8}
          iridescenceThicknessRange={[60, 180]}
          anisotropicBlur={0.05}
          distortion={0.06}
          distortionScale={0.18}
          temporalDistortion={0.04}
          samples={2}
          resolution={256}
        />
      )}
    </Text3D>
  );
}
