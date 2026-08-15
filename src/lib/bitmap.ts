/** Blit a transferred ImageBitmap onto a canvas — consumes the bitmap. */
export function displayBitmap(canvas: HTMLCanvasElement, bitmap: ImageBitmap): void {
  const ctx = canvas.getContext("bitmaprenderer");
  ctx?.transferFromImageBitmap(bitmap);
}
