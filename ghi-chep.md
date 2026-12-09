# Ghi chép — BE Express JS16, bài tối 25/11

Môi trường: Node 24.19, Express 5.3.1, MongoDB chạy bằng `mongodb-memory-server` (Atlas bị VPN chặn TLS lúc làm bài, xem mục cuối).

---

## Bài 1 — Săn 5 bug

Lần chạy đầu: **9 bước FAIL** (2, 7, 8, 9, 10, 12, 13, 14, 15) — đúng như đề nói, 9 FAIL nhưng chỉ 5 bug, vì 6 bước 7/8/12/13/14 chung một nguyên nhân, và bước 9 chỉ hiện ra sau khi sửa xong nguyên nhân đó.

| Bước FAIL | Em đoán | Dừng ở file:dòng | Sửa ở file:dòng | Cũ -> mới |
|---|---|---|---|---|
| 2. `GET /products/count` trả 404 `"Không có product này"` | Câu message này chỉ có trong `getById`, vậy `/:id` đã bắt chuỗi `"count"` trước khi tới route `/count` → lỗi thứ tự khai báo route | `server/routes/product-routes.js:8-9` | `server/routes/product-routes.js:9` | `router.get('/:id', ...)` đứng trước `router.get('/count', ...)` → chuyển `'/count'` lên trước `'/:id'` |
| 7, 8, 12, 13, 14. Body JSON gửi đúng nhưng server trả `"Body phải là một object"` (POST) / `"change phải là số nguyên"` (PATCH), đơn hàng không tạo được | Controller nhận `req.body` là `undefined` → middleware parse JSON chưa chạy trước route. Nghi `express.json()` bị đăng ký sau các `app.use('/products', ...)` | `server/app.js:15` | `server/app.js:13` | `app.use(express.json())` nằm sau 3 dòng `app.use('/products' / '/orders' / '/reports')` → chuyển lên **trước** toàn bộ route |
| 9. Body JSON hỏng: nhận **HTML + stack trace** `SyntaxError: Expected double-quoted property name...` thay vì `{ "message": "Body không phải JSON hợp lệ" }` | Có lỗi nhưng error middleware của mình không được gọi → Express dùng handler mặc định. Nhớ lại: error middleware phải có **đủ 4 tham số** | `server/middlewares/error-handler.js:5` | `server/middlewares/error-handler.js:5` | `function errorHandler(err, req, res)` → `function errorHandler(err, req, res, next)` |
| 10. `DELETE /products/<id 1>` **không token**: trả 401 nhưng 300ms sau product vẫn bị xoá | Response 401 đúng nhưng request vẫn chạy tiếp vào controller → middleware thiếu `return` sau khi gửi response | `server/middlewares/require-token.js:6` | `server/middlewares/require-token.js:7` | sau `res.status(401).json({...})` thêm `return;` |
| 15. `GET /orders/<id 201>` trả 404 `"Không tìm thấy route"` | 404 này là của `notFound`, nghĩa là không route nào khớp. So path khai báo (`/orders/:id`) với prefix lúc mount (`/orders`) → path thật thành `/orders/orders/:id` | `server/routes/order-routes.js:10` | `server/routes/order-routes.js:10` | `router.get('/orders/:id', ...)` → `router.get('/:id', ...)` |

Ghi chú cách dò: cả 5 bug nằm trong `app.js`, `routes/`, `middlewares/` — `controllers/`, `repositories/`, `data-sources/` không sửa một dòng nào. Ba bug (thứ tự `/count`, `express.json()` sau route, `return` sau 401) tìm ra bằng cách đọc body ở dòng `nhận:` rồi Ctrl+Shift+F câu message đó trong `server/`; hai bug còn lại (arity của error handler, prefix khi mount router) phải mở doc Express 5 phần *Error handling* và *Router* mới chắc.

**Xong khi:**

```
node kiem-tra.js          -> PASS 18, FAIL 0.
node so-sanh.js           -> Giống 16, khác 0.
```

---

## Bài 2 — Multer, `express.static`, CORS

### 1. Multer — `POST /products/:id/image`

File: `server/middlewares/upload-image.js` (mới), route ở `server/routes/product-routes.js`, xử lý ở `server/controllers/product-controller.js`.

- `diskStorage` ghi vào `server/uploads/`; tên file = `Date.now()` + `crypto.randomBytes(6)` + đuôi suy ra **từ MIME**, không lấy từ tên client gửi — đổi đuôi `.txt` thành `.png` cũng không lừa được.
- `limits.fileSize = 1MB` → ảnh 2MB bị chặn với `LIMIT_FILE_SIZE`.
- `fileFilter` chỉ nhận `image/png|jpeg|webp|gif`, loại khác trả lỗi code `INVALID_FILE_TYPE`.
- Hai lỗi trên được `error-handler.js` map thành **400 + JSON `{ message }`** (không rơi về 500, không trả HTML).
- `requireToken` đặt **trước** Multer: sai token thì file chưa hề được ghi xuống đĩa.
- Product không tồn tại → xoá file vừa ghi rồi trả 404, nên `uploads/` không bị rác.

### 2. `express.static`

`app.use('/uploads', express.static(path.join(__dirname, 'uploads')))` → `GET /uploads/<file>.png` trả đúng bytes và `Content-Type: image/png` (static tự suy từ đuôi file). Không đòi token vì thẻ `<img>` của trình duyệt không gửi được header `Authorization`.

### 3. CORS

File: `server/middlewares/cors.js` (mới), đăng ký trước route trong `app.js`.

- Whitelist `http://localhost:5173` (đọc từ `CORS_ORIGIN`, cho phép nhiều origin cách nhau dấu phẩy).
- Origin được phép → thêm `Access-Control-Allow-Origin` + `Vary: Origin`. Origin khác → **không** thêm header (server vẫn trả 200, trình duyệt tự chặn đọc).
- `OPTIONS` preflight trả **204** kèm `Allow-Methods`, `Allow-Headers: authorization,content-type`.
- Middleware này đặt **trước** `requireToken`: preflight không mang token, nếu để sau token thì bị 401 và trình duyệt không bao giờ gửi POST thật.

**Xong khi:** `node kiem-tra-btvn.js` → `PASS 9, FAIL 0.`

---

## Cách chạy lại

```bash
npm install
npm start                                   # Express :3000
$env:PORT=3001; node node-thuan/server.js    # Node thuần :3001 (để chạy so-sanh.js)
node kiem-tra.js
node kiem-tra-btvn.js
node so-sanh.js
```

`.env` (cạnh `package.json`) cần `MONGO_URL` + `DB_NAME`. Lúc làm bài, Atlas không kết nối được từ máy này (VPN chặn TLS tới port 27017 — `read ECONNRESET` trong Compass), nên đã dùng `mongodb-memory-server` để chạy 3 script chấm.
