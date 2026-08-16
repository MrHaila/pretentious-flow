# Research: Blue-noise texture on the GPU

Ticket: [04-blue-noise-on-gpu](../issues/04-blue-noise-on-gpu.md) · Branch: `research/blue-noise-gpu`
Asset: `src/assets/blue-noise-128.png` — PNG, 128×128, 8-bit RGBA, non-interlaced, 25,681 bytes, tiling (verified with `file`).

Sources are primary only: Vite official docs, W3C WebGPU/WGSL specs, MDN (Web API reference pages, per HTML spec).

## 1. Getting the PNG URL inside the Vite module Worker

**Recommended: a static import of the asset.**

```ts
// src/pipeline/gpu/renderer.ts (or a helper imported by it)
import blueNoiseUrl from "../../assets/blue-noise-128.png";
```

- Importing a static asset returns its resolved public URL: `/src/assets/blue-noise-128.png` in dev, `/assets/blue-noise-128.<hash>.png` in the production build. `.png` is on Vite's built-in asset list — no `?url` suffix needed (it would also work). [Vite docs — Importing Asset as URL](https://vite.dev/guide/assets.html#importing-asset-as-url), [Explicit URL Imports](https://vite.dev/guide/assets.html#explicit-url-imports).
- Referenced assets join the build graph and get hashed names / plugin processing. [Vite docs](https://vite.dev/guide/assets.html#importing-asset-as-url)
- Size check: the file is 25,681 B > `assetsInlineLimit` default 4,096 B, so it is never base64-inlined; both dev and build serve a real URL. (Were it inlined, the returned `data:` URL still works with `fetch`.) [Vite docs — assetsInlineLimit](https://vite.dev/guide/assets.html#importing-asset-as-url)
- This is a plain module-graph import, so it resolves identically inside a worker: the worker is created with `new Worker(new URL("./gpu/worker.ts", import.meta.url), { type: "module" })` (src/pipeline/client.ts:24) — the constructor syntax Vite documents and recommends — and in dev the worker runs as native ESM while Vite serves/rewrites its imports; in build the worker's module graph (including the asset import) is bundled into its chunk. [Vite docs — Web Workers](https://vite.dev/guide/features.html#web-workers)

**Alternative:** `new URL("../../assets/blue-noise-128.png", import.meta.url).href` — natively correct in dev, transformed at build, but the URL string must be static and the pattern carries caveats (no SSR, needs `import.meta.url` support in build target). [Vite docs — new URL](https://vite.dev/guide/assets.html#new-url-url-import-meta-url). The static import is simpler and equally bundler-analyzable; prefer it.

## 2. Decode path in the worker (and determinism)

```ts
const res = await fetch(blueNoiseUrl);
const blob = await res.blob();
const bitmap = await createImageBitmap(blob, {
  colorSpaceConversion: "none",
  premultiplyAlpha: "none",
});
```

- `createImageBitmap` is exposed on `WorkerGlobalScope` (workers), and accepts a `Blob`. [MDN — WorkerGlobalScope.createImageBitmap](https://developer.mozilla.org/en-US/docs/Web/API/WorkerGlobalScope/createImageBitmap), [MDN — createImageBitmap](https://developer.mozilla.org/en-US/docs/Web/API/Window/createImageBitmap) (accepted sources include `Blob`; options below).
- **Determinism:** PNG is lossless; our file is plain 8-bit RGBA non-interlaced, so pixel values are exact once decoded. The only decode option with implementation-defined behavior is `colorSpaceConversion`, whose default `"default"` "indicates that implementation-specific behavior is used" — pass `"none"` to close that door (matters if the PNG ever carries an ICC/gAMA profile). `premultiplyAlpha: "none"` keeps channels as stored. [MDN — createImageBitmap options](https://developer.mozilla.org/en-US/docs/Web/API/Window/createImageBitmap#options)
- The WebGPU spec confirms these are the levers: for an `ImageBitmap` source, "Premultiplication is controlled via `premultiplyAlpha`. Color space is controlled via `colorSpaceConversion`." [WebGPU spec §3.11 Color Spaces and Encoding](https://www.w3.org/TR/webgpu/#color-spaces)
- The `OffscreenCanvas` 2d `drawImage` → `getImageData` route is only needed for a raw-byte upload; it is strictly more work (one extra full copy through a `Uint8ClampedArray` + `queue.writeTexture`) and buys nothing here.

**ImageBitmap → GPUTexture: yes, direct copy.** `ImageBitmap` is a `GPUCopyExternalImageSource`. [WebGPU spec — GPUCopyExternalImageSourceInfo](https://www.w3.org/TR/webgpu/#GPUCopyExternalImageSourceInfo)

```ts
device.queue.copyExternalImageToTexture({ source: bitmap }, { texture }, [128, 128]);
bitmap.close(); // "The copy source data is captured at the moment that copyExternalImageToTexture() is issued" — safe to close now
```

Validation rules that matter (quoted/paraphrased from the spec's `copyExternalImageToTexture` device-timeline steps — [WebGPU spec §19 GPUQueue](https://www.w3.org/TR/webgpu/#dom-gpuqueue-copyexternalimagetotexture)):

- `texture.usage` must include **both `RENDER_ATTACHMENT` and `COPY_DST`**.
- `texture.format` must be a plain color format supporting `RENDER_ATTACHMENT`, of unorm/unorm-srgb or float/ufloat kind. **`rgba8unorm` qualifies; so does `r8unorm`.**
- Destination texel = "an equivalent texel representation" of the color-managed RGBA source value; a destination with fewer channels ignores the extras (R survives in `r8unorm`). [WebGPU spec §3.11.1](https://www.w3.org/TR/webgpu/#color-space-conversions)
- Encoding metadata lives on the copy call, not the texture: `GPUCopyExternalImageDestInfo` defaults `colorSpace: "srgb"`, `premultipliedAlpha: false` — both correct for an un-premultiplied PNG threshold map. [WebGPU spec §11.2.4](https://www.w3.org/TR/webgpu/#GPUCopyExternalImageDestInfo)

No staging buffer, no `writeTexture`, no `getImageData`.

## 3. Texture + sampler config

```ts
const texture = device.createTexture({
  size: [128, 128],
  format: "rgba8unorm",
  usage:
    GPUTextureUsage.TEXTURE_BINDING |
    GPUTextureUsage.COPY_DST |
    GPUTextureUsage.RENDER_ATTACHMENT, // required by copyExternalImageToTexture validation
});
```

- **Format — recommend `rgba8unorm`**: the PNG decodes to RGBA, the copy target must be 4-byte-capable anyway to receive the ImageBitmap (see rules above; `rgba8unorm` is valid), and it matches every other texture in `renderer.ts` (all `mkTex` scratch textures are `rgba8unorm`). Waste is 49,152 B of VRAM — irrelevant. `r8unorm` is legal (plain, unorm, renderable; R survives the copy) and saves that, at the cost of a format unlike anything else in the renderer. Not worth it.
- **Usage flags:** `TEXTURE_BINDING` (sampled in the dither pass) + `COPY_DST` + `RENDER_ATTACHMENT` (both mandated by the copy validation above — even though we never render into it).
- **Sampler — prefer none.** A threshold lookup is an exact texel fetch: `textureLoad` "reads a single texel from a texture without sampling or filtering" [WGSL spec §17.7.4 textureLoad](https://www.w3.org/TR/WGSL/#textureLoad). Compute the wrapped coordinate in-shader (§4). If a sampling path is ever wanted (e.g. a UV-based variant): `addressModeU/V: "repeat"`, `magFilter/minFilter: "nearest"`; WebGPU has no WebGL-style NPOT wrap restriction, and 128 is a power of two regardless. ([MDN — GPUSamplerDescriptor](https://developer.mozilla.org/en-US/docs/Web/API/GPUDevice/createSampler))

## 4. Threshold-indexing math at arbitrary grid fractions

Settled by the map: grid resolution is a fraction of image width, computed at the **export** resolution (5120×2880), and every raster (export 5120×2880, preview 2560×1440, thumb 640×360) nearest-upscales that one shared grid.

- Grid dims: `Gw = round(f × 5120)`, `Gh = round(f × 2880)` (16:9 keeps aspect). The dither pass renders at `Gw×Gh`; the composite is sampled down to grid resolution inside that pass (downsampling mechanics are the spec ticket's business, not this one).
- Per fragment, the grid pixel coordinate is `g = vec2i(pos.xy)` (integer texel index in `[0, Gw)×[0, Gh)`).
- Threshold texel: **`g mod 128`, per axis.** Because wrap is per-coordinate, the 128px pattern tiles seamlessly for *any* `Gw`/`Gh` — no relationship between grid size and 128 is required. And since 128 = 2⁷, mod is a bitmask:
  - WGSL `%`: for unsigned ints, the unique `r` with `e1 = q×e2 + r`, `0 ≤ r < e2` ([WGSL spec — arithmetic expressions, Remainder](https://www.w3.org/TR/WGSL/#arithmetic-expr)); `&` bitwise-and exists on integer vectors. `g % 128 == g & 127` — both exact; write whichever reads better.
- **Scale consistency is by construction, not by math:** export, preview, and thumb all bind the *same* `Gw×Gh` grid pass output and nearest-upscale it to their target (upscale factor `target.width / Gw`, e.g. `f = 0.04 → Gw = 205`: export ×24.98, preview ×12.49, thumb ×3.12). Identical `g`-space ⇒ identical mod-128 threshold lookups ⇒ identical dot placement at every raster scale. There is never a per-target grid recompute to drift.
- Phase note: the pattern is anchored at the grid origin (0,0). If a future ticket wants the pattern anchored to the image (it already is — grid origin = image origin at all scales, since the grid is shared), nothing changes.

WGSL threshold snippet for the dither pass:

```wgsl
@group(0) @binding(0) var srcTex: texture_2d<f32>; // composite, read at grid res
@group(0) @binding(1) var bnTex: texture_2d<f32>;  // 128×128 rgba8unorm blue noise
@group(0) @binding(2) var<uniform> params: vec4f;  // x = strength/offset (spec's call)

@fragment
fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let g = vec2i(pos.xy);                             // grid pixel coordinate
  let threshold = textureLoad(bnTex, g & vec2i(127), 0).r; // mod-128 wrap, exact texel fetch
  let l = dot(textureLoad(srcTex, g, 0).rgb, vec3f(0.3, 0.59, 0.11));
  let on = select(0.0, 1.0, l > threshold);
  return vec4f(vec3f(on), 1.0);
}
```

## 5. Lifecycle fit with GpuRenderer

- The renderer's persistent resources (`sampler`, `pipelines`, `params`) are created once in the constructor; `static async create()` (`renderer.ts:313`) already awaits adapter/device — that is the natural async home for fetch → decode → `copyExternalImageToTexture`. Store the texture/view as a `readonly` field beside `sampler`; `create()` failing (fetch/decode error) throws into the existing worker error path (`post({type:"error"})`), same as a device-init failure.
- Bind group: follow the existing pattern — `submit()` creates bind groups per submit from stored views (`renderer.ts:425-462`); bind `bnTex.createView()` (created once, cached) exactly like `slot.comp.createView()` resources. No new persistent bind group needed.
- **Dims-independent ⇒ not a `DimsSlot` member.** The slots map (`renderer.ts:325`) exists because scratch textures depend on target dims; a 128×128 threshold texture does not. Create once per renderer lifetime, never recreate per render.
- HMR: `client.ts:283-294` recreates the whole worker on `src/pipeline`/`src/lib` edits → fresh `GpuRenderer.create()` → re-fetch. Cost is one cached-HTTP GET (dev serves the stable `/src/assets/...` URL; build serves a content-hashed immutable URL). No special handling.
- Nothing to `destroy()`: like the pipelines and param buffers, the texture is released when the worker (and its GPUDevice) dies. The renderer has no teardown path today and doesn't need one for this.

## Recommended approach (summary)

1. `import blueNoiseUrl from "../../assets/blue-noise-128.png"` in the renderer module — bundled, hashed, dev+build correct, worker-safe.
2. In `GpuRenderer.create()`: `fetch` → `blob` → `createImageBitmap(blob, { colorSpaceConversion: "none", premultiplyAlpha: "none" })`.
3. Create a persistent 128×128 `rgba8unorm` texture with `TEXTURE_BINDING | COPY_DST | RENDER_ATTACHMENT`, upload via one `queue.copyExternalImageToTexture`, `bitmap.close()`. Keep the view beside `this.sampler`.
4. Dither pass at canonical grid res (`Gw = round(f×5120)` etc., shared by all rasters per the map); threshold = `textureLoad(bnTex, g & 127, 0).r` — no sampler, no mips, exact.
5. Bind group per submit via the existing `bind()` helper; texture never enters `DimsSlot`; no destroy/HMR code beyond what exists.

## Open notes for the spec ticket (not blockers)

- If the PNG is grayscale-in-RGBA (all four channels equal) either channel works; the shader reads `.r`. If some tool ever writes the noise into a single channel with alpha, `.r` still works — decode options above don't touch channel values.
- `f` so small that `Gw < 128` is fine — mod-128 indexing doesn't require the grid to cover the pattern (it just shows a crop).
- Bayer 8×8 (the other v1 algo) can share the exact same indexing scheme with a 128-constant `mod 8` — texture-load path unifies both algorithms behind one bind-group slot if desired.

## Sources

- Vite: [Importing Asset as URL](https://vite.dev/guide/assets.html#importing-asset-as-url) · [Explicit URL Imports](https://vite.dev/guide/assets.html#explicit-url-imports) · [new URL(url, import.meta.url)](https://vite.dev/guide/assets.html#new-url-url-import-meta-url) · [Web Workers](https://vite.dev/guide/features.html#web-workers)
- WebGPU: [GPUQueue.copyExternalImageToTexture](https://www.w3.org/TR/webgpu/#dom-gpuqueue-copyexternalimagetotexture) (validation: usage must include both RENDER_ATTACHMENT and COPY_DST; format plain/unorm/float) · [GPUCopyExternalImageSourceInfo](https://www.w3.org/TR/webgpu/#GPUCopyExternalImageSourceInfo) (ImageBitmap source; capture-at-issue) · [GPUCopyExternalImageDestInfo](https://www.w3.org/TR/webgpu/#GPUCopyExternalImageDestInfo) (colorSpace/premultipliedAlpha defaults) · [§3.11 Color Spaces](https://www.w3.org/TR/webgpu/#color-spaces) (ImageBitmap decode levers; channel fill/drop)
- WGSL: [§17.7.4 textureLoad](https://www.w3.org/TR/WGSL/#textureLoad) · [Arithmetic expressions (Remainder)](https://www.w3.org/TR/WGSL/#arithmetic-expr)
- MDN: [createImageBitmap (options)](https://developer.mozilla.org/en-US/docs/Web/API/Window/createImageBitmap) · [WorkerGlobalScope.createImageBitmap](https://developer.mozilla.org/en-US/docs/Web/API/WorkerGlobalScope/createImageBitmap) · [GPUDevice.createSampler](https://developer.mozilla.org/en-US/docs/Web/API/GPUDevice/createSampler)
