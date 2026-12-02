

import multer from 'multer';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const uploadDirectory = path.join(
  os.tmpdir(),
  'lpg-gas-booking',
  'deliveries'
);

fs.mkdirSync(uploadDirectory, { recursive: true });

const allowedTypes = new Map([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp']
]);

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, callback) =>
      callback(null, uploadDirectory),

    filename: (_req, file, callback) =>
      callback(
        null,
        `${crypto.randomUUID()}${allowedTypes.get(file.mimetype) || path.extname(file.originalname)}`
      )
  }),

  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 1
  },

  fileFilter: (_req, file, callback) =>
    allowedTypes.has(file.mimetype)
      ? callback(null, true)
      : callback(new Error('Upload a JPG, PNG, or WebP delivery photo.'))
});

const deliveryPhotoUpload = (req, res, next) =>
  upload.single('photo')(req, res, (error) => {
    if (!error) return next();

    const status = error.code === 'LIMIT_FILE_SIZE' ? 413 : 400;

    res.status(status).json({
      success: false,
      message: error.message || 'Could not upload the delivery photo.'
    });
  });

export default deliveryPhotoUpload;

