"use client";

import { useEffect, useState } from "react";
import { getGPUTier, TierResult } from "detect-gpu";

export type DeviceTier = "low" | "high" | "none";

// Self-hosted copy of detect-gpu's benchmark JSON (see public/gpu-benchmarks)
// instead of the package's default of fetching from unpkg at runtime. Keeps
// the hero's very-first-load path off a third-party CDN entirely — no
// external request, nothing to fail if unpkg is slow/blocked/down.
const BENCHMARKS_URL = "/gpu-benchmarks";

// getGPUTier() creates a temporary WebGL context and does a benchmark-data
// lookup — cheap, but no reason to repeat it for every component that calls
// useDeviceTier() (Hero, DitherHandCanvas, DeviceDebugMenu all do). Every
// hook instance in a session shares this one in-flight/resolved promise.
let gpuTierPromise: Promise<TierResult> | null = null;
function getSharedGPUTier(): Promise<TierResult> {
  if (!gpuTierPromise) {
    gpuTierPromise = getGPUTier({ benchmarksURL: BENCHMARKS_URL });
  }
  return gpuTierPromise;
}

/**
 * Maps detect-gpu's benchmark-based result to our three-tier model.
 *
 * detect-gpu classifies against a real GPU benchmark database (gfxbench.com
 * scores) rather than guessing from hand-picked renderer-string substrings,
 * so it correctly handles GPUs/browsers our own heuristic couldn't — e.g.
 * privacy-hardened browsers that block the renderer string, or newer budget
 * Android GPUs no static pattern list would know about.
 *
 * - WEBGL_UNSUPPORTED → "none": no WebGL context could be created at all.
 * - tier 0 or 1 (blocklisted, reported <30fps, or renderer string
 *   unavailable) → "low": use the static fallback image + simple material.
 * - tier 2 or 3 (>=30fps, benchmarked) → "high": full shader + liquid glass.
 */
function mapGPUTierToDeviceTier(result: TierResult): DeviceTier {
  if (result.type === "WEBGL_UNSUPPORTED") return "none";

  // A "tier 2" benchmark score (30-59fps on a basic test) might be fine for
  // desktop, but on mobile devices it translates to heavy lag when running
  // complex multi-pass FBO shaders (ShaderGradient + MeshTransmissionMaterial)
  // due to thermal throttling and high screen resolutions.
  // We require a solid tier 3 (60+ fps) for mobile devices to get the shader.
  if (result.isMobile) {
    return result.tier >= 3 ? "high" : "low";
  }

  return result.tier >= 2 ? "high" : "low";
}

/**
 * Returns the device performance tier for the current session.
 *
 * - Initialises as "high" so capable devices never see a downgraded first
 *   frame — the GPU benchmark lookup below resolves well before the R3F
 *   canvas becomes visible (which waits on its own readiness gates).
 * - A `DEBUG_DEVICE_TIER` localStorage override (set via DeviceDebugMenu)
 *   always takes priority over the detected tier.
 */
export function useDeviceTier(): DeviceTier {
  const [tier, setTier] = useState<DeviceTier>("high");

  useEffect(() => {
    let cancelled = false;

    const applyOverrideOrDetect = () => {
      const override = localStorage.getItem("DEBUG_DEVICE_TIER") as DeviceTier | null;
      if (override && ["low", "high", "none"].includes(override)) {
        setTier(override);
        return;
      }

      getSharedGPUTier().then((result) => {
        if (cancelled) return;
        // Re-check the override in case it was set while the (shared,
        // possibly already-resolved) GPU lookup was in flight.
        const latestOverride = localStorage.getItem("DEBUG_DEVICE_TIER") as DeviceTier | null;
        if (latestOverride && ["low", "high", "none"].includes(latestOverride)) {
          setTier(latestOverride);
        } else {
          setTier(mapGPUTierToDeviceTier(result));
        }
      });
    };

    applyOverrideOrDetect();

    window.addEventListener("deviceTierChange", applyOverrideOrDetect);
    return () => {
      cancelled = true;
      window.removeEventListener("deviceTierChange", applyOverrideOrDetect);
    };
  }, []);

  return tier;
}

export function setDeviceTierOverride(tier: DeviceTier | null) {
  if (tier) {
    localStorage.setItem("DEBUG_DEVICE_TIER", tier);
  } else {
    localStorage.removeItem("DEBUG_DEVICE_TIER");
  }
  window.dispatchEvent(new Event("deviceTierChange"));
}

export function getDeviceTierOverride(): DeviceTier | null {
  if (typeof window === "undefined") return null;
  const override = localStorage.getItem("DEBUG_DEVICE_TIER") as DeviceTier | null;
  return override && ["low", "high", "none"].includes(override) ? override : null;
}
