const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const config = require('./config');
const { bad } = require('./errors');

fs.mkdirSync(config.uploadDir, { recursive: true });

const ALLOWED = {
  word: ['.doc', '.docx', '.odt'],
  pdf: ['.pdf'],
  image: ['.png', '.jpg', '.jpeg', '.webp', '.gif'],
  data: ['.xls', '.xlsx', '.csv', '.zip', '.txt'],
};
const ALL = Object.values(ALLOWED).flat();

const storage = multer.diskStorage({
  destination: config.uploadDir,
  filename: (_req, file, cb) => cb(null, `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${path.extname(file.originalname).toLowerCase()}`),
});

function uploader({ kinds = Object.keys(ALLOWED), maxMb = 25 } = {}) {
  const exts = kinds.flatMap((k) => ALLOWED[k]);
  return multer({
    storage,
    limits: { fileSize: maxMb * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      if (!exts.includes(ext)) return cb(bad(`File type ${ext} is not permitted. Allowed: ${exts.join(', ')}`));
      cb(null, true);
    },
  });
}
module.exports = { uploader, ALLOWED, ALL };
