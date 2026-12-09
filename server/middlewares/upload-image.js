// Upload ảnh bằng Multer: lưu vào server/uploads/, chỉ nhận ảnh, tối đa 1MB.
// Lỗi được gắn status 400 + code để error-handler trả JSON { message }.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const multer = require('multer');

const UPLOAD_DIR = path.join(__dirname, '..', 'uploads');
const MAX_SIZE = 1024 * 1024; // 1MB, để ảnh 2MB bị từ chối

// MIME -> phần mở rộng, dùng luôn cho tên file trên đĩa (không tin tên client gửi)
const IMAGE_TYPES = new Map([
  ['image/png', '.png'],
  ['image/jpeg', '.jpg'],
  ['image/webp', '.webp'],
  ['image/gif', '.gif'],
]);

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination(req, file, cb) {
    cb(null, UPLOAD_DIR);
  },
  filename(req, file, cb) {
    const ext = IMAGE_TYPES.get(file.mimetype) || '.bin';
    cb(null, `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_SIZE, files: 1, fields: 5 },
  fileFilter(req, file, cb) {
    if (!IMAGE_TYPES.has(file.mimetype)) {
      const error = new Error('Chỉ nhận ảnh PNG, JPEG, WEBP hoặc GIF');
      error.status = 400;
      error.code = 'INVALID_FILE_TYPE';
      cb(error);
      return;
    }
    cb(null, true);
  },
});

// Xoá file đã ghi xuống đĩa khi request thất bại sau đó (ví dụ product không tồn tại).
// Dùng bản sync để file chắc chắn đã biến mất trước khi controller trả response.
function removeUploaded(imageUrl) {
  if (typeof imageUrl !== 'string' || !imageUrl.startsWith('/uploads/')) return;
  const filePath = path.join(UPLOAD_DIR, path.basename(imageUrl));
  fs.rmSync(filePath, { force: true });
}

module.exports = { upload, UPLOAD_DIR, removeUploaded, MAX_SIZE };
