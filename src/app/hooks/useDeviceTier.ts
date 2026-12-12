"use client";

import { useSyncExternalStore } from "react";
import { getGPUTier, type TierResult } from "detect-gpu";

export type DeviceTier = "low" | "high" | "none" | "pending";

// Self-hosted copy of detect-gpu's benchmark JSON (public/gpu-benchmarks)
// so first-load never depends on a third-party CDN.
const BENCHMARKS_URL = "/gpu-benchmarks";
const OVERRIDE_STORAGE_KEY = "DEBUG_DEVICE_TIER";

const VALID_OVERRIDES = new Set<DeviceTier>(["low", "high", "none"]);

let detectedTier: DeviceTier = "pending";
let detectionStarted = false;
const listeners = new Set<() => void>();

function notifyListeners() {
  listeners.forEach((listener) => listener());
}

function mapGPUTierToDeviceTier(result: TierResult): DeviceTier {
  if (result.type === "WEBGL_UNSUPPORTED") return "none";
  // Mobile requires tier 3 (60+ fps) for multi-pass FBO shaders due to
  // thermal throttling and high DPR; desktop handles tier 2+.
  if (result.isMobile) {
    return result.tier >= 3 ? "high" : "low";
  }
  return result.tier >= 2 ? "high" : "low";
}

function ensureDetectionStarted() {
  if (detectionStarted || typeof window === "undefined") return;
  detectionStarted = true;
  getGPUTier({ benchmarksURL: BENCHMARKS_URL })
    .then((result) => {
      detectedTier = mapGPUTierToDeviceTier(result);
      notifyListeners();
    })
    .catch(() => {
      detectedTier = "low";
      notifyListeners();
    });
}

export function getDeviceTierOverride(): DeviceTier | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(OVERRIDE_STORAGE_KEY) as DeviceTier | null;
    return raw && VALID_OVERRIDES.has(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function setDeviceTierOverride(tier: DeviceTier | null) {
  if (typeof window === "undefined") return;
  try {
    if (tier && VALID_OVERRIDES.has(tier)) {
      localStorage.setItem(OVERRIDE_STORAGE_KEY, tier);
    } else {
      localStorage.removeItem(OVERRIDE_STORAGE_KEY);
    }
  } catch {
    // Ignore storage failures in restricted browsing modes.
  }
  notifyListeners();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  ensureDetectionStarted();
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): DeviceTier {
  const override = getDeviceTierOverride();
  if (override) return override;
  ensureDetectionStarted();
  return detectedTier;
}

function getServerSnapshot(): DeviceTier {
  return "pending";
}

/**
 * Returns the device GPU tier for the current session:
 * - `"pending"` until the shared `detect-gpu` lookup resolves (unless overridden).
 * - `"high"` / `"low"` / `"none"` once resolved.
 */
export function useDeviceTier(): DeviceTier {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
