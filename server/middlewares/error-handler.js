function notFound(req, res) {
  res.status(404).json({ message: 'Không tìm thấy route' });
}

function errorHandler(err, req, res, next) {
  if (err.type === 'entity.parse.failed') {
    res.status(400).json({ message: 'Body không phải JSON hợp lệ' });
    return;
  }
  // Lỗi từ Multer: file quá lớn, sai loại file, sai tên field
  if (err.code === 'LIMIT_FILE_SIZE') {
    res.status(400).json({ message: 'Ảnh vượt quá 1MB' });
    return;
  }
  if (err.code === 'INVALID_FILE_TYPE') {
    res.status(400).json({ message: err.message });
    return;
  }
  if (err.name === 'MulterError') {
    res.status(400).json({ message: `Upload không hợp lệ: ${err.message}` });
    return;
  }
  console.error(err);
  res.status(500).json({ message: 'Lỗi server' });
}

module.exports = { notFound, errorHandler };
