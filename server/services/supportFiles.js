/**
 * Support ticket attachments: images and PDF, at most 5 MB each.
 *
 * Kept on the media server when it is configured, otherwise in a private
 * folder that is not served (server/data/support-files). Either way the panels
 * read a file only through the ticket's own API route, which checks who asks.
 * The type comes from the file's first bytes, never from the browser.
 */
const { AsyncResource } = require('async_hooks');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const mediaStore = require('./mediaStore');

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_FILES = 5;
const LOCAL_REF = /^local:\/\/(t_[1-9]\d*|platform)\/([0-9a-f]{32})$/;

const filesRoot = () => path.resolve(process.env.SUPPORT_FILES_DIR || path.join(__dirname, '..', 'data', 'support-files'));

function typeOf(buffer) {
  if (!buffer || buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (/^GIF8[79]a/.test(buffer.toString('latin1', 0, 6))) return 'image/gif';
  if (buffer.toString('latin1', 0, 4) === 'RIFF' && buffer.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  if (buffer.toString('latin1', 0, 5) === '%PDF-') return 'application/pdf';
  return null;
}

const parser = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_BYTES, files: MAX_FILES } }).array('attachments', MAX_FILES);

// Reads the form (multipart, or plain JSON without files) and refuses files
// that are too big, too many or of another type, before anything is stored.
// A large upload ends in a socket event, outside the request's tenant context
// (tenantContext.js); bind() carries that context on to the next handlers.
function acceptFiles(req, res, next) {
  parser(req, res, AsyncResource.bind((error) => {
    if (error) {
      const tooMany = `You can attach at most ${MAX_FILES} files.`;
      const message = {
        LIMIT_FILE_SIZE: 'Each file can be at most 5 MB.',
        LIMIT_FILE_COUNT: tooMany,
        LIMIT_UNEXPECTED_FILE: tooMany,
      }[error.code] || 'The attached files could not be read. Please try again.';
      return res.status(error.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ error: message });
    }
    if ((req.files || []).some((file) => !typeOf(file.buffer))) {
      return res.status(400).json({ error: 'Only images (JPG, PNG, GIF, WebP) and PDF files can be attached.' });
    }
    return next();
  }));
}

async function removeFiles(attachments) {
  for (const { ref } of attachments || []) {
    const local = LOCAL_REF.exec(ref);
    await (local ? fs.promises.unlink(path.join(filesRoot(), local[1], local[2])) : mediaStore.remove(ref))
      .catch((error) => console.error('[support] Could not remove an attachment:', error.message));
  }
}

// A website ticket without a workspace (tenantId null) keeps its files in the platform scope.
async function saveFiles(files, tenantId) {
  const scope = tenantId == null ? mediaStore.PLATFORM_SCOPE : mediaStore.scopeForTenant(tenantId);
  const saved = [];
  try {
    for (const file of files || []) {
      const id = crypto.randomBytes(16).toString('hex');
      const mime = typeOf(file.buffer);
      // multer gives multipart file names as latin1 bytes.
      const name = (Buffer.from(file.originalname || '', 'latin1').toString('utf8').replace(/[\\/\u0000-\u001f"]/g, '_').trim() || 'file').slice(0, 120);
      let ref;
      if (mediaStore.enabled()) {
        ({ ref } = await mediaStore.save({ data: file.buffer, mime, name, source: 'support', scope }));
      } else {
        const dir = path.join(filesRoot(), scope);
        await fs.promises.mkdir(dir, { recursive: true });
        await fs.promises.writeFile(path.join(dir, id), file.buffer);
        ref = `local://${scope}/${id}`;
      }
      saved.push({ id, name, mime, size: file.size, ref });
    }
  } catch (error) {
    await removeFiles(saved);
    throw error;
  }
  return saved;
}

async function readFile(attachment) {
  const local = LOCAL_REF.exec(attachment.ref);
  if (!local) return mediaStore.read(attachment.ref);
  return fs.promises.readFile(path.join(filesRoot(), local[1], local[2]))
    .catch(() => { throw Object.assign(new Error('This file is no longer available.'), { status: 404 }); });
}

// Answers a download. `attachment` comes from a message the caller may read.
async function sendFile(res, attachment) {
  const data = await readFile(attachment);
  res.set({
    'Content-Type': attachment.mime,
    'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(attachment.name)}`,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-store',
  });
  return res.send(data);
}

// Files kept on this server's disk for one workspace (tenant data deletion).
const removeLocalFolder = (tenantId) => fs.promises.rm(path.join(filesRoot(), mediaStore.scopeForTenant(tenantId)), { recursive: true, force: true });

module.exports = { MAX_BYTES, MAX_FILES, typeOf, acceptFiles, saveFiles, removeFiles, readFile, sendFile, removeLocalFolder };
