// CORS: chỉ cho phép các origin trong danh sách (mặc định http://localhost:5173).
// Origin khác vẫn nhận response bình thường nhưng KHÔNG có header Access-Control-Allow-*,
// nên trình duyệt sẽ chặn đọc response. Preflight OPTIONS trả 204 cho origin được phép.
const ALLOWED_ORIGINS = (process.env.CORS_ORIGIN || 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

const ALLOWED_METHODS = 'GET,POST,PATCH,DELETE,OPTIONS';
const ALLOWED_HEADERS = 'authorization,content-type';

function cors(req, res, next) {
  const origin = req.get('Origin');
  const allowed = Boolean(origin) && ALLOWED_ORIGINS.includes(origin);

  if (allowed) {
    res.set('Access-Control-Allow-Origin', origin);
    res.set('Vary', 'Origin');
  }

  if (req.method === 'OPTIONS') {
    if (allowed) {
      res.set('Access-Control-Allow-Methods', ALLOWED_METHODS);
      res.set('Access-Control-Allow-Headers', ALLOWED_HEADERS);
      res.set('Access-Control-Max-Age', '600');
    }
    res.status(204).end();
    return;
  }

  next();
}

module.exports = cors;
module.exports.ALLOWED_ORIGINS = ALLOWED_ORIGINS;
