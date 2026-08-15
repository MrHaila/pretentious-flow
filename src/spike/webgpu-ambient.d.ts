// PROTOTYPE — throwaway spike: ambient shims for WebGPU bits missing from
// this TypeScript lib build (globals + canvas getContext overload).
declare const GPUBufferUsage: {
  COPY_DST: number;
  STORAGE: number;
  UNIFORM: number;
};
declare const GPUTextureUsage: {
  TEXTURE_BINDING: number;
  RENDER_ATTACHMENT: number;
};

interface HTMLCanvasElement {
  getContext(contextId: "webgpu"): GPUCanvasContext | null;
}
