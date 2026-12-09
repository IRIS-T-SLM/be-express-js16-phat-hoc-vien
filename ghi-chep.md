# Ghi chép — BE Express JS16, bài tối 25/11

Môi trường: Node 24.19, Express 5.3, morgan 1.12, multer 2.5, cors 2.8. MongoDB chạy bằng `mongodb-memory-server` (Atlas bị VPN chặn TLS lúc làm bài).

---

## Bài 1 — Săn 5 bug

Lần chạy đầu (bản gốc chưa sửa): **PASS 9, FAIL 9** — FAIL đúng các bước 2, 7, 8, 9, 10, 12, 13, 14, 15. 9 FAIL nhưng chỉ 5 bug: bước 7/8/12/13/14 chung một nguyên nhân, và bước 9 chỉ hiện ra sau khi sửa xong nguyên nhân đó.

| Bước FAIL | Em đoán | Dừng ở file:dòng | Sửa ở file:dòng | Cũ -> mới |
|---|---|---|---|---|
| 2. `GET /products/count` trả 404 `"Không có product này"` | Câu message này chỉ có trong `getById`, vậy `/:id` đã bắt chuỗi `"count"` trước khi tới route `/count` → lỗi thứ tự khai báo route | `server/routes/product-routes.js:8-9` | `server/routes/product-routes.js:9` | `router.get('/:id', ...)` đứng trước `router.get('/count', ...)` → chuyển `'/count'` lên trước `'/:id'` |
| 7, 8, 12, 13, 14. Body JSON gửi đúng nhưng server trả `"Body phải là một object"` (POST) / `"change phải là số nguyên"` (PATCH), đơn hàng không tạo được | Controller nhận `req.body` là `undefined` → middleware parse JSON chưa chạy trước route. Nghi `express.json()` bị đăng ký sau các `app.use('/products', ...)` | `server/app.js:15` | `server/app.js:13` | `app.use(express.json())` nằm sau 3 dòng `app.use('/products' / '/orders' / '/reports')` → chuyển lên **trước** toàn bộ route |
| 9. Body JSON hỏng: nhận **HTML + stack trace** `SyntaxError: Expected double-quoted property name...` thay vì `{ "message": "Body không phải JSON hợp lệ" }` | Có lỗi nhưng error middleware của mình không được gọi → Express dùng handler mặc định. Nhớ lại: error middleware phải có **đủ 4 tham số** | `server/middlewares/error-handler.js:5` | `server/middlewares/error-handler.js:5` | `function errorHandler(err, req, res)` → `function errorHandler(err, req, res, next)` |
| 10. `DELETE /products/<id 1>` **không token**: trả 401 nhưng 300ms sau product vẫn bị xoá | Response 401 đúng nhưng request vẫn chạy tiếp vào controller → middleware thiếu `return` sau khi gửi response | `server/middlewares/require-token.js:6` | `server/middlewares/require-token.js:7` | sau `res.status(401).json({...})` thêm `return;` |
| 15. `GET /orders/<id 201>` trả 404 `"Không tìm thấy route"` | 404 này là của `notFound`, nghĩa là không route nào khớp. So path khai báo (`/orders/:id`) với prefix lúc mount (`/orders`) → path thật thành `/orders/orders/:id` | `server/routes/order-routes.js:10` | `server/routes/order-routes.js:10` | `router.get('/orders/:id', ...)` → `router.get('/:id', ...)` |

Cách dò: cả 5 bug nằm trong `app.js`, `routes/`, `middlewares/` — `controllers/`, `repositories/`, `data-sources/` không sửa dòng nào. Ba bug đầu tìm bằng cách đọc body ở dòng `nhận:` rồi Ctrl+Shift+F câu message đó trong `server/`; hai bug sau (arity của error handler, prefix khi mount router) phải mở doc Express 5 phần *Error handling* và *Router* mới chắc.

**Xong khi:** `node kiem-tra.js` → `PASS 18, FAIL 0.` · `node so-sanh.js` → `Giống 16, khác 0.`

---

## Bài 2 — Morgan, Multer, `express.static`, CORS

### 1. Morgan — log request

**Format `dev` in ra gì mà `logRequest` không in?**

`logRequest` cũ chỉ có `console.log(req.method, req.url)` → được **method + url**. `dev` là `:method :url :status :response-time ms - :res[content-length]`, thêm ba thứ:

- **`:status`** — mã trạng thái, tô màu theo nhóm: 2xx xanh lá, 3xx cyan, 4xx vàng, 5xx đỏ.
- **`:response-time`** — số ms từ lúc morgan nhận request tới lúc response header được ghi.
- **`:res[content-length]`** — độ dài body trả về (byte), in `-` nếu response không có header đó.

**Morgan in lúc request vừa tới hay lúc response đã gửi xong? Vì sao biết được status?**

In **lúc response đã gửi xong**: nó gắn listener vào `res` (bắt sự kiện header/finish) rồi mới đọc `res.statusCode` và `res.getHeader('content-length')` để in. Status và độ dài body chỉ biết sau khi controller trả lời, nếu in ngay lúc request tới thì hai thông tin này chưa tồn tại. Muốn in sớm thì dùng option `immediate: true` — đổi lại là **mất** status và content-length.

**Đã làm:** `app.use(morgan('dev'))` đặt đầu pipeline trong `app.js`, xoá `server/middlewares/log-request.js`. Log thật khi chạy `kiem-tra.js`:

```
GET /products/000000000000000000000099 404 2.085 ms - 37
GET /orders/000000000000000000000201 200 1.679 ms - 251
GET /khong-co 404 0.240 ms - 38
```

`kiem-tra.js` vẫn `PASS 18, FAIL 0.`

### 2. Multer — upload ảnh cho product

**Body gửi file có phải JSON không? Vì sao `express.json()` không đọc được nó?**

Không phải JSON. Form có file gửi dạng `multipart/form-data`: body chia thành nhiều phần, ngăn cách bằng chuỗi `boundary` khai báo trong header `Content-Type`, mỗi phần có header riêng (`Content-Disposition`, `Content-Type`) rồi mới tới bytes thô của file. `express.json()` chỉ parse khi `Content-Type: application/json`; gặp `multipart/form-data` nó bỏ qua → `req.body` rỗng, file không có chỗ nào để vào. Phải có middleware chuyên đọc multipart (Multer).

**Multer báo file quá lớn hay sai loại bằng cách nào? Lỗi đó đi tới đâu trong server?**

Multer **không throw** mà gọi `next(err)`:

- quá `limits.fileSize` → `MulterError` với `err.code === 'LIMIT_FILE_SIZE'`;
- `fileFilter` từ chối → lỗi mình tự tạo, gắn `err.code = 'INVALID_FILE_TYPE'`.

Lỗi đi tới **error middleware đặt cuối cùng** trong `app.js`, tức hàm `(err, req, res, next)`. Ở đó map hai code trên thành **400 + JSON `{ message }`**. Nếu không có error middleware (hoặc nó thiếu tham số `next` như bug bài 1) thì Express dùng handler mặc định → trả **HTML 500** kèm stack trace.

**Multer lưu file xong thì controller mới biết product có hay không. Product không có thì file đã lưu xử lý thế nào?**

Multer ghi file xuống đĩa **trước** khi controller chạy, nên nếu controller trả 404 mà không làm gì thì file nằm lại thành rác trong `uploads/`. Cách xử lý: controller kiểm tra product, không có thì **tự xoá file vừa ghi** (`removeUploaded(imageUrl)` → `fs.rm` theo `path.basename`) rồi mới trả 404. Bước 6 của `kiem-tra-btvn.js` kiểm tra đúng việc này: `404` **và** `uploads/` không tăng thêm file.

**Đã làm:** route `POST /products/:id/image` với `requireToken` **trước** Multer (sai token thì file chưa hề được ghi), `diskStorage` vào `server/uploads/`, tên file random + đuôi suy từ MIME, `limits.fileSize = 1MB`, `fileFilter` chỉ nhận png/jpeg/webp/gif, lưu `imageUrl = /uploads/<tên file>` vào DB.

### 3. `express.static`

`app.use('/uploads', express.static(path.join(__dirname, 'uploads')))` → `GET /uploads/<file>.png` trả đúng bytes và `Content-Type: image/png` (static tự suy từ đuôi file). Không đòi token, vì thẻ `<img>` của trình duyệt không gửi được header `Authorization`.

### 4. CORS

Dùng package `cors` với whitelist `http://localhost:5173` (đọc từ `CORS_ORIGIN`, cho phép nhiều origin cách nhau dấu phẩy):

- Origin được phép → thêm `Access-Control-Allow-Origin` + `Vary: Origin`. Origin khác → **không** thêm header (server vẫn trả 200, trình duyệt tự chặn việc đọc response).
- Preflight `OPTIONS` trả **204** kèm `Allow-Methods`, `Allow-Headers: authorization,content-type`.
- Đặt **trước** `requireToken`: preflight không mang token, nếu để sau thì bị 401 và trình duyệt không bao giờ gửi POST thật.

_(Câu hỏi lý thuyết của phần 3 và 4: chờ phần đề còn thiếu — sẽ điền khi có đủ nội dung)_

**Xong khi:** `node kiem-tra-btvn.js` → `PASS 9, FAIL 0.`

---

## Cách chạy lại

```bash
npm install                                  # express, mongodb, morgan, multer, cors
npm start                                    # Express :3000
$env:PORT=3001; node node-thuan/server.js     # Node thuần :3001 (cho so-sanh.js)
node kiem-tra.js
node kiem-tra-btvn.js
node so-sanh.js
```

`.env` (cạnh `package.json`) cần `MONGO_URL` + `DB_NAME`.
