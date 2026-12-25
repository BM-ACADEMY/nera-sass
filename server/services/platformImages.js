/**
 * Images uploaded by platform staff: sidebar logos (Customization) and
 * announcement banners.
 *
 * The uploaded file itself is never stored or served. Its content decides what
 * it is (not its name or MIME type), and only a new WebP made from it, without
 * metadata, is written to uploads/platform/ under a random name. A changed
 * image always gets a new name, so the files can be cached for a year.
 *
 * sharp is loaded on first use: if it is missing on a server, uploads answer
 * with an error and everything else keeps working.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const express = require('express');
const multer = require('multer');
const { uploadsRoot } = require('./tenantUploads');

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_PIXELS = 40_000_000;
const LOGO_HEIGHT = 192; // px: over 3 times the largest size it is shown in (58)
const LOGO_RATIOS = { square: [1, 1], wide: [1.2, 2.2] }; // width / height
const EMPTY_ALPHA = 8; // of 255: up to this a pixel counts as empty
const MIN_CROP = 32; // px
const NAME = /^[a-f0-9]{32}\.webp$/;
const PUBLIC_PREFIX = '/uploads/platform/';
const INPUT = { limitInputPixels: MAX_PIXELS, failOn: 'error' };

class ImageError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
    this.code = 'IMAGE_INVALID';
  }
}

let loaded = null;
function sharp(...args) {
  if (!loaded) {
    loaded = require('sharp');
    // Only the three decoders this service accepts can ever run.
    loaded.block({ operation: ['VipsForeignLoad'] });
    loaded.unblock({ operation: ['VipsForeignLoadJpeg', 'VipsForeignLoadPng', 'VipsForeignLoadWebp'] });
  }
  return loaded(...args);
}

const folder = () => path.join(uploadsRoot(), 'platform');
const isName = (name) => typeof name === 'string' && NAME.test(name);
const publicPath = (name) => (isName(name) ? PUBLIC_PREFIX + name : null);

// ── Receiving ───────────────────────────────────────────────

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_BYTES, files: 1, fields: 20, fieldSize: 20000 } });

// Reads one image from the form field `field` into req.file (memory only).
const receive = (field) => (req, res, next) => upload.single(field)(req, res, (error) => {
  if (!error) return next();
  if (error.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'The image is larger than 5 MB.', code: 'IMAGE_INVALID' });
  return res.status(400).json({ error: 'Send one image file.', code: 'IMAGE_INVALID' });
});

// ── Checking ────────────────────────────────────────────────

function kindOf(buffer) {
  if (buffer.length < 16) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpeg';
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buffer.toString('latin1', 0, 4) === 'RIFF' && buffer.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return null;
}

// An animated PNG has an acTL chunk before its first image data; sharp would
// quietly read only the first frame.
function isAnimatedPng(buffer) {
  for (let at = 8; at + 8 <= buffer.length;) {
    const type = buffer.toString('latin1', at + 4, at + 8);
    if (type === 'acTL') return true;
    if (type === 'IDAT') return false;
    at += buffer.readUInt32BE(at) + 12;
  }
  return false;
}

// The image's size as people see it (after its EXIF rotation).
async function inspect(buffer) {
  const kind = Buffer.isBuffer(buffer) ? kindOf(buffer) : null;
  if (!kind) throw new ImageError('Use a PNG, JPG or WebP image.');
  if (buffer.length > MAX_BYTES) throw new ImageError('The image is larger than 5 MB.', 413);
  let meta;
  try {
    meta = await sharp(buffer, INPUT).metadata();
  } catch (error) {
    if (/pixel limit/i.test(error.message)) throw new ImageError('The image has too many pixels. Use a smaller one.');
    throw new ImageError('This image file is damaged. Try another one.');
  }
  if (meta.format !== kind) throw new ImageError('Use a PNG, JPG or WebP image.');
  if ((meta.pages || 1) > 1 || (kind === 'png' && isAnimatedPng(buffer))) throw new ImageError('Animated images are not supported.');
  if (meta.width * meta.height > MAX_PIXELS) throw new ImageError('The image has too many pixels. Use a smaller one.');
  const turned = meta.orientation >= 5;
  return { width: turned ? meta.height : meta.width, height: turned ? meta.width : meta.height, hasAlpha: meta.hasAlpha };
}

// ── Making files ────────────────────────────────────────────

async function encode(work) {
  try {
    return await work();
  } catch (error) {
    if (error instanceof ImageError) throw error;
    throw new ImageError('This image file is damaged. Try another one.');
  }
}

async function write(buffer) {
  await fs.promises.mkdir(folder(), { recursive: true });
  const name = `${crypto.randomBytes(16).toString('hex')}.webp`;
  await fs.promises.writeFile(path.join(folder(), name), buffer, { flag: 'wx' });
  return name;
}

// The part of an image that is not transparent, { left, top, width, height } in
// pixels of the upright image. LogoTab's logoCrop.js finds the same one.
async function contentBox(buffer, { width, height, hasAlpha }) {
  if (!hasAlpha) return { left: 0, top: 0, width, height };
  const alpha = await encode(() => sharp(buffer, INPUT).rotate().extractChannel('alpha').raw().toBuffer());
  let [left, top, right, bottom] = [width, -1, -1, -1];
  for (let y = 0, at = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1, at += 1) {
      if (alpha[at] <= EMPTY_ALPHA) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (top < 0) top = y;
      bottom = y;
    }
  }
  if (top < 0) throw new ImageError('This image is fully transparent. Choose one with a visible logo.');
  return { left, top, width: right - left + 1, height: bottom - top + 1 };
}

/**
 * A sidebar logo. Empty transparent borders are removed first; `crop` is
 * { x, y, width, height } in pixels of what is left. It may reach past the
 * image, and that part is filled with `background` (a hex colour, or null for
 * transparent). A 'square' logo is as wide as it is tall, a 'wide' one 1.2 to
 * 2.2 times. Without a crop the whole image fits in.
 * Returns { file, ratio }, ratio being width / height.
 */
async function saveLogo(buffer, { crop = null, shape = 'square', background = null } = {}) {
  const box = await contentBox(buffer, await inspect(buffer));
  const { width, height } = box;
  const [least, most] = LOGO_RATIOS[shape];
  const fitting = Math.min(most, Math.max(least, width / height));
  const full = Math.max(height, width / fitting);
  const area = crop || { x: (width - full * fitting) / 2, y: (height - full) / 2, width: full * fitting, height: full };
  const longest = Math.max(width, height);
  if (![area.x, area.y, area.width, area.height].every(Number.isFinite) || Math.max(area.width, area.height) > longest * 4) throw new ImageError('The crop is not valid.');
  if (Math.min(area.width, area.height) < MIN_CROP) throw new ImageError('The selected part is too small. Zoom out or use a larger image.');
  const ratio = area.width / area.height;
  if (ratio < least - 0.01 || ratio > most + 0.01) throw new ImageError('The crop does not have the chosen shape.');

  const left = Math.max(0, Math.round(area.x));
  const top = Math.max(0, Math.round(area.y));
  const right = Math.min(width, Math.round(area.x + area.width));
  const bottom = Math.min(height, Math.round(area.y + area.height));
  if (right - left < 1 || bottom - top < 1) throw new ImageError('The crop is outside the image.');

  const outHeight = Math.min(LOGO_HEIGHT, Math.round(area.height)); // never enlarged
  const outWidth = Math.round(outHeight * ratio);
  const scale = outHeight / area.height;
  const partWidth = Math.min(outWidth, Math.max(1, Math.round((right - left) * scale)));
  const partHeight = Math.min(outHeight, Math.max(1, Math.round((bottom - top) * scale)));
  const place = (offset, part, whole) => Math.min(whole - part, Math.max(0, Math.round(offset * scale)));

  const data = await encode(async () => {
    const part = await sharp(buffer, INPUT).rotate()
      .extract({ left: box.left + left, top: box.top + top, width: right - left, height: bottom - top })
      .resize(partWidth, partHeight, { fit: 'fill' })
      .png()
      .toBuffer();
    return sharp({ create: { width: outWidth, height: outHeight, channels: 4, background: background || { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: part, left: place(left - area.x, partWidth, outWidth), top: place(top - area.y, partHeight, outHeight) }])
      .webp({ quality: 90, alphaQuality: 100 })
      .toBuffer();
  });
  return { file: await write(data), ratio: Math.round((outWidth / outHeight) * 1000) / 1000 };
}

const BANNER_WIDTHS = [640, 1280];
const BANNER_TARGET = 150 * 1024;
const BANNER_QUALITY = [82, 72, 62, 52, 42, 32];

/**
 * An announcement banner in two widths (never enlarged). Each one takes the
 * best quality that stays under 150 KB; a very busy picture may end slightly
 * above it. Returns { small, large, small_width, width, height }, the size being
 * that of the large one.
 */
async function saveBanner(buffer) {
  const { width, height } = await inspect(buffer);
  if (width < 320 || height < 160) throw new ImageError('The image is too small. Use one at least 640 px wide.');
  if (width / height > 3 || height / width > 2) throw new ImageError('Use an image that is not that wide or tall (between 3:1 and 1:2).');
  const make = (wanted) => encode(async () => {
    const image = await sharp(buffer, INPUT).rotate().resize({ width: wanted, withoutEnlargement: true }).png({ compressionLevel: 1 }).toBuffer();
    let out;
    for (const quality of BANNER_QUALITY) {
      out = await sharp(image, INPUT).webp({ quality }).toBuffer({ resolveWithObject: true });
      if (out.data.length <= BANNER_TARGET) break;
    }
    return out;
  });
  const [small, large] = [await make(BANNER_WIDTHS[0]), await make(BANNER_WIDTHS[1])];
  const names = [await write(small.data)];
  try {
    names.push(await write(large.data));
  } catch (error) {
    await remove(names);
    throw error;
  }
  return { small: names[0], large: names[1], small_width: small.info.width, width: large.info.width, height: large.info.height };
}

// ── Replacing and deleting ──────────────────────────────────

// Deletes files made here. A file that cannot be deleted only wastes space.
async function remove(names) {
  await Promise.all([names].flat().filter(isName).map((name) => fs.promises.unlink(path.join(folder(), name))
    .catch((error) => { if (error.code !== 'ENOENT') console.error('[platform images] Could not delete', name, error.code); })));
}

/**
 * Puts new files in use: `update()` stores their names in the database and
 * returns the names they replaced. The old files go only after that worked;
 * if it fails the new ones go and the old image stays in use.
 */
async function replace(newNames, update) {
  let old;
  try {
    old = await update();
  } catch (error) {
    await remove(newNames);
    throw error;
  }
  await remove(old || []);
}

// ── Serving ─────────────────────────────────────────────────

// GET /uploads/platform/<name>. Unknown names end here with 404.
const files = express.static(folder(), { index: false, dotfiles: 'ignore', immutable: true, maxAge: '365d' });
function serve(req, res) {
  if (!isName(req.path.slice(1))) return res.status(404).end();
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'" });
  return files(req, res, () => res.status(404).set('Cache-Control', 'no-store').end());
}

module.exports = { MAX_BYTES, LOGO_HEIGHT, LOGO_RATIOS, ImageError, folder, isName, publicPath, receive, inspect, encode, sharp, INPUT, write, saveLogo, saveBanner, remove, replace, serve };
