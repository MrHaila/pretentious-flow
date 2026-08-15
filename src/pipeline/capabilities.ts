// Feature detection gate (wayfinder decisions,
// .scratch/render-perf/issues/07-grilling-feature-detection.md): detection
// order at GalleryView mount, before worker boot — secure context →
// navigator.gpu → adapter (one retry) → worker ready handshake. First failure
// = capability missing → static front-page warning.

export type MissingCapability =
  | "insecure-context"
  | "no-webgpu"
  | "no-adapter"
  | "worker-handshake";

export const CAPABILITY_HINTS: Record<MissingCapability, string> = {
  "insecure-context": "This page is not in a secure context — open it over HTTPS or localhost.",
  "no-webgpu": "navigator.gpu is missing — WebGPU requires Chrome/Edge 113+.",
  "no-adapter": "No GPU adapter available — check your browser's graphics settings or drivers.",
  "worker-handshake":
    "The render worker failed to start — WebGPU in a Worker (OffscreenCanvas) is required.",
};

/**
 * Run the detection chain; `boot` performs the worker ready handshake.
 * Resolves null when every capability is present.
 */
export async function detectCapabilities(
  boot: () => Promise<void>,
): Promise<MissingCapability | null> {
  if (!isSecureContext) return "insecure-context";
  if (!navigator.gpu) return "no-webgpu";
  let adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
  if (!adapter) {
    // transient adapter failure: one retry after a short delay, then missing
    await new Promise((r) => setTimeout(r, 500));
    adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
  }
  if (!adapter) return "no-adapter";
  try {
    await boot();
  } catch {
    return "worker-handshake";
  }
  return null;
}
