// PROTOTYPE — throwaway spike: ambient shims for WebGPU bits missing from
// this TypeScript lib build (globals + canvas getContext overload).
declare const GPUBufferUsage: {
  COPY_DST: number;
  STORAGE: number;
  UNIFORM: number;
  MAP_READ: number;
};
declare const GPUTextureUsage: {
  TEXTURE_BINDING: number;
  RENDER_ATTACHMENT: number;
  COPY_SRC: number;
};
declare const GPUMapMode: { READ: number };

interface HTMLCanvasElement {
  getContext(contextId: "webgpu"): GPUCanvasContext | null;
}
