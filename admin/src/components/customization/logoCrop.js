import { LOGO_RATIOS } from '../../theme/runtime';

/**
 * The part cut out of an uploaded logo. `draft` is { image, left, top, width,
 * height, shape, zoom, x, y, background }: left to height are the image without
 * its empty transparent borders, x and y the centre of the cut in pixels of
 * that. At zoom 1 the whole logo just fits.
 */
export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 5;

const EMPTY_ALPHA = 8; // as on the server (services/platformImages.js)
const STRIP = 512; // rows read at a time, so a large image needs little memory

// The part of `image` that is not transparent; null when there is none.
export function contentBox(image) {
  const { naturalWidth: width, naturalHeight: height } = image;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = Math.min(STRIP, height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  let [left, top, right, bottom] = [width, -1, -1, -1];
  for (let start = 0; start < height; start += STRIP) {
    const rows = Math.min(STRIP, height - start);
    ctx.clearRect(0, 0, width, canvas.height);
    ctx.drawImage(image, 0, -start);
    const { data } = ctx.getImageData(0, 0, width, rows);
    for (let y = 0, at = 3; y < rows; y += 1) {
      for (let x = 0; x < width; x += 1, at += 4) {
        if (data[at] <= EMPTY_ALPHA) continue;
        if (x < left) left = x;
        if (x > right) right = x;
        if (top < 0) top = start + y;
        bottom = start + y;
      }
    }
  }
  return top < 0 ? null : { left, top, width: right - left + 1, height: bottom - top + 1 };
}

const [WIDE_FROM, WIDE_TO] = LOGO_RATIOS.wide;

// Starts with the whole logo, in the shape that suits it.
export const startCrop = (box) => ({ ...box, shape: box.width / box.height >= WIDE_FROM ? 'wide' : 'square', zoom: 1, x: box.width / 2, y: box.height / 2 });

// Width / height of the cut. A wide one follows the logo.
export function cropRatio({ shape, width, height }) {
  if (shape === 'square') return 1;
  const own = width / height;
  return own < WIDE_FROM ? 1.6 : Math.min(WIDE_TO, own);
}

// { x, y, width, height }, as the server takes it.
export function cropArea(draft) {
  const ratio = cropRatio(draft);
  const height = Math.max(draft.height, draft.width / ratio) / draft.zoom;
  const width = height * ratio;
  return { x: draft.x - width / 2, y: draft.y - height / 2, width, height };
}

// Moves the cut; its centre stays on the logo, so something is always in it.
export const moveCrop = (draft, dx, dy) => ({
  ...draft,
  x: Math.min(draft.width, Math.max(0, draft.x + dx)),
  y: Math.min(draft.height, Math.max(0, draft.y + dy)),
});

// The result as a picture, for the preview only. The server makes the real one.
export function drawCrop(canvas, draft, pixels) {
  const { x, y, width, height } = cropArea(draft);
  const scale = pixels / height;
  canvas.width = Math.round(width * scale);
  canvas.height = pixels;
  const ctx = canvas.getContext('2d');
  if (draft.background) {
    ctx.fillStyle = draft.background;
    ctx.fillRect(0, 0, canvas.width, pixels);
  }
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(draft.image, draft.left, draft.top, draft.width, draft.height, -x * scale, -y * scale, draft.width * scale, draft.height * scale);
}
