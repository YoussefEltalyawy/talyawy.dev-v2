"use client";

import * as THREE from "three";

let patched = false;

/**
 * Patches THREE.ShaderChunk with entries @shadergradient/react expects that
 * were renamed/removed in newer Three.js releases, and quiets one specific,
 * known-benign upstream warning.
 *
 * The THREE.Clock deprecation notice ("Please use THREE.Timer instead")
 * isn't coming from our code — @react-three/fiber 9.6.1 (the latest stable
 * release) constructs a `THREE.Clock` internally for every <Canvas>, and
 * three-stdlib's EffectComposer/Water2 do the same. There's no newer stable
 * R3F release yet that moves off Clock (10.x is alpha-only), so this can't
 * be fixed at a call site in this app.
 *
 * Three.js exposes an official hook for this exact situation —
 * `THREE.setConsoleFunction()` — which only intercepts Three's own internal
 * log/warn/error calls. That's different from (and safer than) reassigning
 * the browser's global `console.warn`, which is what this file used to do:
 * that reassignment made every OTHER console.warn call in the app — from
 * any file — report this file's line as its source, since devtools
 * attributes a wrapped call to the wrapper's own call site rather than the
 * original caller. Using Three's scoped hook instead means every other
 * warning in the app keeps showing its real origin.
 */
export function ensureShaderGradientCompat() {
  if (patched || typeof window === "undefined") return;
  patched = true;

  THREE.setConsoleFunction((type, message, ...params) => {
    if (message.includes("Clock: This module has been deprecated")) {
      return;
    }
    const log = type === "warn" ? console.warn : type === "error" ? console.error : console.log;
    log(message, ...params);
  });

  if (!THREE.ShaderChunk) return;

  const chunk = THREE.ShaderChunk as Record<string, string>;

  chunk.uv2_pars_vertex = "";
  chunk.uv2_vertex = "";
  chunk.uv2_pars_fragment = "";
  chunk.uv2_fragment = "";

  chunk.colors_pars_fragment ??= chunk.color_pars_fragment ?? "";
  chunk.colors_pars_vertex ??= chunk.color_pars_vertex ?? "";
  chunk.colors_vertex ??= chunk.color_vertex ?? "";
  chunk.colors_fragment ??= chunk.color_fragment ?? "";
  chunk.encodings_pars_fragment ??= chunk.colorspace_pars_fragment ?? "";
  chunk.encodings_fragment ??= chunk.colorspace_fragment ?? "";
}
