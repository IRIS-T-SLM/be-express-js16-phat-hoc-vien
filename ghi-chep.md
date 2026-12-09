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

**Việc:** `GET /uploads/<tên file>` trả đúng file đã upload, ảnh png thì `Content-Type: image/png`. Đã làm: `app.use('/uploads', express.static(path.join(__dirname, 'uploads')))` trong `app.js` → bước 2 của `kiem-tra-btvn.js` PASS.

Mấy điều đọc doc thấy đáng nhớ:

- **Tên thư mục không nằm trong URL.** `express.static('uploads')` mount ở gốc thì file `uploads/a.png` được phục vụ tại `GET /a.png`. Muốn có tiền tố `/uploads/...` thì phải mount có prefix: `app.use('/uploads', express.static(...))` — đúng cái mình cần để `imageUrl` lưu trong DB là `/uploads/<file>`.
- **Không tìm thấy file thì `express.static` KHÔNG trả 404**: nó gọi `next()` (fallthrough) để middleware sau xử lý. Nhờ vậy `GET /uploads/khong-co.png` rơi xuống `notFound` và trả JSON 404 của mình.
- **Nên truyền đường dẫn tuyệt đối** `path.join(__dirname, 'uploads')`: đường dẫn tương đối được tính theo **thư mục chạy lệnh `node`**, chạy từ folder khác là trỏ sai ngay.
- `Content-Type` do `serve-static` suy từ **đuôi file** (`.png` → `image/png`), nên tên file trên đĩa phải giữ đúng đuôi — đó là lý do Multer lưu file với đuôi suy từ MIME chứ không theo tên client gửi.
- Không cần token vì trình duyệt tải ảnh bằng thẻ `<img src="...">` hoặc gõ thẳng URL, không gắn được header `Authorization`; nếu bắt token thì mọi ảnh trong trang FE sẽ 401.

### 4. CORS

**`kiem-tra.js` gọi API không bị chặn. Vậy khi FE gọi sang server khác origin, ai chặn?**

**Trình duyệt chặn, không phải server.** Server vẫn nhận request, vẫn xử lý, vẫn trả 200 — nhưng nếu response thiếu header `Access-Control-Allow-Origin` khớp với origin của trang, browser chặn **JavaScript đọc response** (và nếu preflight fail thì chặn luôn việc gửi request thật). `kiem-tra.js` chạy `fetch` của Node (undici) — Node **không thực thi CORS**, nên nó chẳng thấy chặn gì; curl/Postman cũng vậy. Vì thế CORS bảo vệ người dùng web, **không phải** cơ chế xác thực/phân quyền của API: muốn chặn thật thì phải tự kiểm tra origin và trả 403.

**Request `OPTIONS` (preflight) là gì, khi nào trình duyệt gửi nó trước request thật?**

Là request "hỏi trước" do **browser tự gửi**, mang `Access-Control-Request-Method` và `Access-Control-Request-Headers` để xin phép dùng method/header đó; server trả lời bằng `Access-Control-Allow-Methods`, `Access-Control-Allow-Headers`, `Access-Control-Allow-Origin` (package `cors` trả **204**). Browser chỉ gửi preflight khi request **không** phải "simple request":

- method không thuộc `GET` / `HEAD` / `POST`;
- có header không thuộc CORS-safelisted (ví dụ `Authorization`);
- `Content-Type` không thuộc `application/x-www-form-urlencoded`, `multipart/form-data`, `text/plain`.

Trong bài này: `POST /products` với `Authorization` + `Content-Type: application/json` → **có** preflight; upload ảnh multipart kèm `Authorization` cũng **có**. Đó là lý do middleware CORS phải đứng **trước** `requireToken`: preflight không mang token, nếu để sau thì nó bị 401 và browser không bao giờ gửi POST thật.

**Option `origin` dạng chuỗi và dạng mảng khác nhau thế nào khi origin không được phép (vd `http://localhost:4000`) gọi tới?**

- **Dạng chuỗi** `origin: 'http://localhost:5173'`: chỉ so đúng **một** giá trị với `req.headers.origin`. Không khớp → package **không set** header `Access-Control-Allow-Origin` nào; request **vẫn chạy tới route**, response vẫn `200`, chỉ browser chặn đọc.
- **Dạng mảng** `origin: ['http://localhost:5173', /\.example\.com$/]`: duyệt từng phần tử (chuỗi hoặc RegExp), khớp phần tử nào thì **reflect chính origin của request** vào header; không khớp phần tử nào thì cũng không có header — **kết quả với `localhost:4000` y như dạng chuỗi**. Khác biệt nằm ở chỗ cho phép **nhiều** origin và cho phép RegExp, không phải ở cách từ chối.
- Cả hai dạng đều **không chặn** request ở phía server. Ngoài ra `origin: '*'` trả header `*` cho mọi origin, nhưng `*` không dùng được cùng `credentials: true`.

**Đã làm:** `app.use(cors({ origin: fn, methods: [...], allowedHeaders: ['authorization','content-type'] }))`, trong đó `fn` trả `true` khi origin nằm trong whitelist (`CORS_ORIGIN`, mặc định `http://localhost:5173`) **hoặc** khi request không có `Origin` (curl, `kiem-tra.js`), trả `false` cho origin khác → không có header. Đặt trước `requireToken` trong `app.js`.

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
