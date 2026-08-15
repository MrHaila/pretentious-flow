# Grilling: feature detection + front-page warning

Status: resolved
Type: grilling
Blocked by: (none)

## Question

Required feature set is now known from the spikes: WebGPU (adapter must appear), OffscreenCanvas webgpu context in a Worker, `transferToImageBitmap`, bitmaprenderer, `convertToBlob`. What exactly do we detect, in what order, and what does the front-page warning say/look like when capability is missing? Include the secure-context (HTTPS/localhost) check.

## Answer

Locked with Teemu, 2026-08-15:

1. **Detection order** at GalleryView mount, before worker boot: `isSecureContext` → `navigator.gpu` → `requestAdapter({ powerPreference: 'high-performance' })` non-null → worker `ready` handshake (OffscreenCanvas webgpu context + pipeline creation) with short timeout. First failure = capability missing.
2. **Warning**: centered card replacing the Gallery — "WebGPU required" + one line naming the missing piece and likely fix (Chrome/Edge 113+ over HTTPS/localhost). Static text, no thumbnails, no dead UI.
3. **Transient adapter failure**: one retry after a short delay, then missing. No polling loop.
4. **Device loss mid-session**: warning card overlay "GPU device lost — reload to retry"; no auto-restart.
