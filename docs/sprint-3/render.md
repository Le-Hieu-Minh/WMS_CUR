# Deploy WMS lên Render

Bản deploy thứ hai, song song với [Docker](./docker.md). Render là PaaS: bạn đưa repo, Render tự build, chạy, cấp HTTPS và tên miền `*.onrender.com`. Không phải quản lý máy chủ, đổi lại ít quyền kiểm soát hơn.

| | Docker trên VPS ([docker.md](./docker.md)) | Render ([render.yaml](../../render.yaml)) |
|---|---|---|
| Ai chạy máy chủ | Bạn | Render |
| HTTPS | Tự cài reverse proxy + chứng chỉ | Có sẵn |
| Cấu hình nằm ở | `docker-compose.yml`, `.env.docker` | `render.yaml` + biến môi trường trên dashboard |
| Database | PostgreSQL trong container, volume | Render Postgres (hoặc Neon) |
| Migration | Service `migrate` chạy trước backend | Chạy trong lệnh khởi động (`start:render`) |
| Chi phí học | Học được Linux, Docker, Nginx | Học được PaaS, Blueprint, giới hạn gói free |

## 1. Thành phần

```mermaid
flowchart LR
    B[Trình duyệt] -->|"https://wms-web.onrender.com"| W["wms-web<br/>static site"]
    W -->|"rewrite /api/*"| A["wms-api<br/>Node web service"]
    A --> D[("wms-db<br/>Render Postgres")]
```

| Tên | Loại | Làm gì |
|-----|------|--------|
| `wms-db` | Postgres, gói `free` | Database. `DATABASE_URL` của `wms-api` lấy tự động bằng `fromDatabase` |
| `wms-api` | Web service, runtime Node | Build: `npm ci --include=dev -w wms-backend && npm run db:generate`. Start: `npm run start:render -w wms-backend` |
| `wms-web` | Static site | Build React với `VITE_API_BASE_URL=/api/v1`, publish `frontend/dist` |

Vì sao những lựa chọn này:

- **Runtime Node, không phải Docker.** Để học thêm một kiểu deploy khác. Docker trên Render cũng được, nhưng Render không cho chọn stage (`--target`) mà luôn build stage cuối.
- **`--include=dev` khi build.** Cần CLI `prisma` (devDependency) để sinh Prisma Client và chạy migration.
- **Migration và seed chạy lúc khởi động.** Gói free không có `preDeployCommand`. `start:render` = `prisma migrate deploy && node prisma/seed.js && node src/server.js`. Cả hai bước đều chỉ thêm phần còn thiếu, nên chạy lại mỗi lần khởi động không sao. Nhờ vậy, khi phiên bản mới thêm quyền thì seed tự cập nhật.
- **Rewrite `/api/*` sang `wms-api`.** Trình duyệt chỉ thấy một origin (`wms-web.onrender.com`), nên cookie refresh token (`SameSite=Strict`) hoạt động. Nếu frontend gọi thẳng `wms-api.onrender.com`, đó là site khác (`onrender.com` nằm trong Public Suffix List), và trình duyệt sẽ không gửi cookie.
- **Region `singapore`.** Gần Việt Nam nhất trong các region Render có. Database và API phải cùng region.

## 2. Các bước deploy

Cần: tài khoản Render và repo trên GitHub/GitLab. Render đọc `render.yaml` từ nhánh bạn chọn, nên code phải được push trước (tự bạn làm).

1. Push nhánh có `render.yaml` lên GitHub.
2. Render Dashboard → **New** → **Blueprint** → chọn repo và nhánh.
3. Render liệt kê 3 tài nguyên và hỏi các biến `sync: false`:

   | Biến | Điền |
   |------|------|
   | `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | Email và mật khẩu Admin đầu tiên (theo chính sách mật khẩu, không dùng `Admin@123`). **Bắt buộc**, thiếu thì `wms-api` không khởi động |
   | `CORS_ORIGIN` | `https://wms-web.onrender.com` (sửa lại ở bước 5 nếu tên khác) |
   | `R2_*`, `TELEGRAM_*` | Để trống nếu chưa dùng |

   `JWT_ACCESS_SECRET` và `JWT_REFRESH_SECRET` do Render tự sinh (`generateValue`). Đừng điền tay.
4. **Apply**. Lần đầu mất vài phút: tạo DB, build API, build web.
5. Xem URL thật của hai service trên dashboard. Nếu Render thêm hậu tố (ví dụ `wms-api-x7k2.onrender.com`):
   - sửa `destination` của rewrite `/api/*` trong `render.yaml`, commit và push;
   - sửa `CORS_ORIGIN` của `wms-api` trên dashboard cho đúng URL của `wms-web`.
6. Mở URL của `wms-web` và đăng nhập bằng Admin vừa khai báo. Sau đó **đổi mật khẩu** trong Cài đặt. Seed không ghi đè mật khẩu nên giá trị cũ trong biến môi trường không còn tác dụng.

Mỗi lần push lên nhánh đã chọn, Render tự deploy lại (auto-deploy).

## 3. Giới hạn của gói free

| Giới hạn | Ảnh hưởng tới WMS |
|----------|-------------------|
| Web service ngủ sau 15 phút không có request, đánh thức mất khoảng 1 phút | Người dùng đầu tiên phải chờ. Bản tin Telegram 7 giờ sáng (`node-cron`) không chạy nếu service đang ngủ |
| Render có thể khởi động lại service bất cứ lúc nào | Không sao: không lưu gì trên đĩa, migrate/seed chạy lại an toàn |
| **Postgres free hết hạn sau 30 ngày**, có thêm 14 ngày để nâng gói, sau đó **bị xóa** | Chỉ dùng để thử. Muốn giữ lâu hơn thì xem mục 4 |
| Postgres free: 1 GB, không backup, mỗi workspace chỉ 1 DB free | Không dùng cho dữ liệu thật |
| Không có shell, không có one-off job | Vì thế seed được đặt trong lệnh khởi động |
| 750 giờ instance free mỗi tháng cho cả workspace | Đủ cho một service chạy liên tục, nhờ ngủ khi rảnh |

Static site không ngủ, nên giao diện luôn mở nhanh. Chỉ request API đầu tiên sau khi service ngủ mới bị chậm.

## 4. Dùng Neon thay Render Postgres

Neon free không hết hạn sau 30 ngày. **Đừng dùng database dev hiện tại.** Hãy tạo project hoặc database Neon **mới** cho bản deploy, để dữ liệu thử không lẫn với dữ liệu dev.

1. Tạo database Neon mới và lấy connection string (có `sslmode=require`).
2. Trong `render.yaml`: xóa khối `databases:`, rồi đổi `DATABASE_URL` thành `sync: false`.
3. Điền connection string vào `DATABASE_URL` của `wms-api` trên dashboard.

## 5. Kiểm tra sau khi deploy

Những điểm sau chưa kiểm chứng được trên máy (cần tài khoản Render), nên phải tự kiểm tra sau lần deploy đầu:

| Kiểm tra | Cách làm | Kỳ vọng |
|----------|----------|---------|
| API sống, có DB | Mở `https://<wms-web>/api/v1/health/ready` | `{"status":"ok","database":"ok"}` |
| Cookie đi qua rewrite | Đăng nhập → DevTools → Application → Cookies → `https://<wms-web>` | Có `wms_refresh`: HttpOnly, Secure, SameSite Strict, Path `/api/v1/auth` |
| Làm mới token qua rewrite | DevTools → Local Storage → sửa `accessToken` thành `x` → bấm sang trang khác | Trang vẫn tải dữ liệu và không bị đẩy về `/login`. Trong Network có `POST /api/v1/auth/refresh` 200 |
| Đăng xuất | Bấm Đăng xuất | Cookie `wms_refresh` biến mất |
| `TRUST_PROXY` đúng | Tra IP công khai của bạn (ví dụ trang "what is my ip"), đăng nhập, mở Nhật ký hoạt động, xem IP của dòng `LOGIN` | IP trong nhật ký = IP công khai của bạn |

Nếu IP trong nhật ký **không** phải IP của bạn mà là IP nội bộ hay IP của proxy, nghĩa là phía trước còn nhiều lớp proxy hơn. Tăng `TRUST_PROXY` (2, rồi 3) trên dashboard cho tới khi khớp, **không tăng quá mức đó**:

- Đặt thấp quá: mọi người dùng chung một IP proxy, chung giới hạn rate limit. Nặng nhất là giới hạn đăng nhập sai (10 lần mỗi 15 phút) bị tính chung cho cả hệ thống.
- Đặt cao quá: client tự ghi `X-Forwarded-For` giả để né rate limit.

Nếu cookie **không** đi qua rewrite (bước kiểm tra cookie thất bại), phương án thay thế là chạy `wms-web` bằng `frontend/Dockerfile` (Nginx) dưới dạng web service, proxy sang `wms-api`. Cần sửa `nginx.conf` để địa chỉ backend lấy từ biến môi trường. Báo lại để làm tiếp.

## 6. Gỡ lỗi

| Hiện tượng | Xem |
|------------|-----|
| Deploy `wms-api` thất bại ở bước start, log có `Production cần SEED_ADMIN_EMAIL...` | Thiếu `SEED_ADMIN_*` |
| Log có `Insecure configuration` | Secret không đạt chính sách. Hiếm khi gặp với giá trị Render tự sinh. Nếu gặp, đặt tay bằng `openssl rand -hex 32` |
| Health check fail, log có lỗi kết nối DB | `DATABASE_URL` sai, hoặc Postgres free đã hết hạn |
| Gọi API thì nhận 404 dạng HTML | Rewrite `/api/*` trỏ sai URL của `wms-api`, hoặc nằm sau rule `/*` |
| Đăng nhập xong bị đá về `/login` | Cookie không đi qua rewrite, xem mục 5 |
| Request đầu tiên rất chậm | Service free đang ngủ, chờ khoảng 1 phút |
