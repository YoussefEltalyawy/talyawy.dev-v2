"use client";

import { ShaderGradient } from "@shadergradient/react";
import { ensureShaderGradientCompat } from "./shadergradient-compat";

ensureShaderGradientCompat();

export default function HeroShaderWave({ isMobile }: { isMobile: boolean }) {
  return (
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
      {...({ fov: 40 } as Record<string, unknown>)}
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
  );
}
