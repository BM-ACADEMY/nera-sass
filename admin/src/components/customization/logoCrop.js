/**
 * The square cut out of an uploaded logo. `draft` is { image, width, height,
 * zoom, x, y, background }: x and y are the centre of the square in pixels of
 * the image. At zoom 1 the whole image just fits, so a wide logo has empty
 * space above and below, filled with the background.
 */
export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 5;

export const startCrop = (width, height) => ({ width, height, zoom: 1, x: width / 2, y: height / 2 });

// { x, y, size }, as the server takes it.
export function cropArea({ width, height, zoom, x, y }) {
  const size = Math.max(width, height) / zoom;
  return { x: x - size / 2, y: y - size / 2, size };
}

// Moves the square; its centre stays on the image, so something is always in it.
export const moveCrop = (draft, dx, dy) => ({
  ...draft,
  x: Math.min(draft.width, Math.max(0, draft.x + dx)),
  y: Math.min(draft.height, Math.max(0, draft.y + dy)),
});

// The result as a picture, for the preview only. The server makes the real one.
export function drawCrop(canvas, draft, pixels) {
  const { x, y, size } = cropArea(draft);
  const scale = pixels / size;
  canvas.width = pixels;
  canvas.height = pixels;
  const ctx = canvas.getContext('2d');
  if (draft.background) {
    ctx.fillStyle = draft.background;
    ctx.fillRect(0, 0, pixels, pixels);
  }
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(draft.image, -x * scale, -y * scale, draft.width * scale, draft.height * scale);
}
