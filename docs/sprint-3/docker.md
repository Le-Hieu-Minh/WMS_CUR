# Chạy WMS bằng Docker

Tài liệu này vừa là hướng dẫn chạy, vừa giải thích từng file Docker của dự án để học. Đọc theo thứ tự: chạy thử trước, rồi đọc phần giải thích.

## 1. Chạy thử trên máy

Cần Docker Desktop (Windows/macOS) hoặc Docker Engine + Compose plugin (Linux).

```bash
cp .env.docker.example .env.docker   # rồi điền POSTGRES_PASSWORD, JWT_*, SEED_ADMIN_*
npm run docker:up                    # build image và chạy nền
npm run docker:seed                  # lần đầu: quyền, vai trò, Admin từ SEED_ADMIN_*
```

Mở http://localhost:8080 và đăng nhập bằng `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`.

Sinh chuỗi ngẫu nhiên cho secret:

```bash
openssl rand -hex 32
# hoặc
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

| Lệnh | Việc làm |
|------|----------|
| `npm run docker:up` | Build lại image nếu code đổi, tạo/khởi động container |
| `npm run docker:ps` | Trạng thái từng container (`healthy`, `exited (0)`...) |
| `npm run docker:logs` | Xem log tất cả container (Ctrl+C để thoát) |
| `npm run docker:seed` | Chạy `prisma/seed.js` trong image migrate |
| `npm run docker:down` | Dừng và xóa container. **Dữ liệu DB vẫn còn** trong volume |

`docker compose --env-file .env.docker down -v` xóa luôn volume, tức là **xóa toàn bộ dữ liệu**. Chỉ dùng khi chắc chắn.

Stack Docker dùng PostgreSQL riêng trong container, không đụng tới Neon hay `backend/.env`. `npm run dev` vẫn chạy như cũ.

## 2. Bức tranh tổng thể

```mermaid
flowchart LR
    B[Trình duyệt] -->|"localhost:8080"| F
    subgraph net["Network nội bộ của compose"]
        F["frontend<br/>Nginx :8080"] -->|"/api/*"| BE["backend<br/>Node :3000"]
        BE --> PG[("postgres :5432<br/>volume pgdata")]
        M["migrate<br/>chạy một lần"] --> PG
    end
```

- Chỉ **frontend** mở cổng ra máy host (`127.0.0.1:8080`). Backend và PostgreSQL chỉ container trong cùng network gọi được, nên không ai ở ngoài kết nối thẳng vào DB.
- Trình duyệt chỉ nói chuyện với một địa chỉ. Nginx trả file giao diện, còn request `/api/...` thì chuyển sang backend. Vì cùng origin nên không cần CORS và cookie refresh token là cookie cùng site.
- Trong network, container gọi nhau bằng **tên service** (`backend`, `postgres`). Docker có DNS nội bộ để phân giải các tên này.

Thứ tự khởi động:

```mermaid
flowchart LR
    P["postgres healthy"] --> MI["migrate exit 0"] --> BA["backend healthy"] --> FR["frontend"]
```

## 3. Image, container, volume

| Khái niệm | Trong dự án | Giải thích ngắn |
|-----------|-------------|-----------------|
| Image | `wms-backend`, `wms-frontend`, `wms-migrate` | Bản đóng gói chỉ đọc: hệ điều hành tối giản + Node + code + dependency |
| Container | `wms-backend-1`... | Một tiến trình chạy từ image. Xóa container không mất image |
| Volume | `wms_pgdata` | Thư mục dữ liệu do Docker quản lý, sống tách khỏi container |
| Network | `wms_default` | Mạng ảo compose tạo cho các service của dự án |
| Build context | thư mục gốc repo | Những file Docker được phép đọc khi build (trừ những gì `.dockerignore` loại) |

## 4. `backend/Dockerfile`: multi-stage build

Một Dockerfile có nhiều `FROM`, mỗi `FROM` là một **stage**. Stage sau chỉ copy đúng thứ cần từ stage trước, nên image cuối không mang theo công cụ build.

| Stage | Từ | Làm gì | Dùng cho |
|-------|----|--------|----------|
| `base` | `node:22.13.1-alpine` | Cài `openssl` (Prisma engine cần) | nền chung |
| `manifests` | base | Copy `package.json`, `package-lock.json` | tận dụng cache |
| `build` | manifests | `npm ci -w wms-backend` (đủ devDependencies), `prisma generate` | sinh Prisma Client |
| `migrate` | build | thêm `src`, `CMD prisma migrate deploy` | service `migrate`, `docker:seed` |
| `prod-deps` | manifests | `npm ci --omit=dev`, copy Prisma Client đã sinh | dependency production |
| `runtime` | base | copy `node_modules` + `src`, `USER node`, `HEALTHCHECK` | service `backend` |

Những điểm đáng học:

- **Build từ thư mục gốc.** Dự án dùng npm workspaces nên chỉ có một `package-lock.json` ở gốc. `-w wms-backend` chỉ cài dependency của backend.
- **Cache theo lớp.** Mỗi lệnh `COPY`/`RUN` tạo một lớp (layer). Docker dùng lại lớp cũ nếu đầu vào không đổi. Copy `package.json` trước rồi `npm ci`, sau đó mới copy code: sửa code thì Docker không phải cài lại dependency.
- **`npm ci` thay vì `npm install`.** `ci` cài đúng phiên bản trong lockfile và báo lỗi nếu lockfile lệch, nên build lại lúc nào cũng ra cùng kết quả.
- **Prisma Client sinh ở stage `build`.** `prisma generate` cần CLI `prisma` (devDependency). Runtime chỉ cần kết quả trong `node_modules/.prisma`, nên copy thư mục đó sang.
- **Không chạy bằng root.** `USER node` (user có sẵn trong image Node). Code và `node_modules` thuộc root, chỉ đọc với user `node`: nếu app bị khai thác, kẻ tấn công không sửa được code hay cài thêm gì.
- **Biến môi trường lúc chạy, không lúc build.** Image không chứa `.env` hay secret. `.dockerignore` chặn mọi file `.env*` khỏi build context, compose truyền cấu hình khi tạo container.
- **`HEALTHCHECK`** gọi `/api/v1/health/ready` bằng chính Node (image alpine không có curl). Endpoint này chạy `SELECT 1`. Docker đánh dấu container `healthy` / `unhealthy`, và compose chỉ khởi động frontend khi backend `healthy`.

`/api/v1/health` (liveness) chỉ nói process còn sống. `/api/v1/health/ready` (readiness) nói process **phục vụ được**, tức là có DB. Khi DB tắt, `ready` trả 503 với thông báo chung, còn chi tiết lỗi chỉ nằm trong log.

## 5. `frontend/Dockerfile` và `frontend/nginx.conf`

Stage `build` chạy `vite build`. Stage `runtime` là `nginxinc/nginx-unprivileged`: Nginx chạy bằng user không phải root, nên lắng nghe cổng 8080 (cổng dưới 1024 cần root). Image cuối chỉ có Nginx và thư mục `dist`, khoảng 75 MB.

`VITE_*` được **nhúng vào JavaScript lúc build**. Đổi `VITE_APP_TIMEZONE` phải build lại image. `VITE_API_BASE_URL=/api/v1` là đường dẫn tương đối, nên cùng image chạy được ở bất kỳ tên miền nào.

`nginx.conf`:

| Khối | Tác dụng |
|------|----------|
| `location /api/` | `proxy_pass` sang `http://backend:3000`, gửi kèm `X-Forwarded-For`, `X-Forwarded-Proto` |
| `resolver 127.0.0.11` + biến `$backend` | Tra lại IP của `backend` mỗi 10 giây. Không có cái này, tạo lại container backend (IP mới) sẽ làm Nginx gọi vào IP cũ |
| `location /assets/` | `expires 1y`: tên file có hash, đổi nội dung là đổi tên |
| `location /` | `try_files ... /index.html` cho React Router; `expires -1` để bản mới có hiệu lực ngay |
| `client_max_body_size 10m` | Cho phép upload 5 MB (mặc định Nginx chỉ 1 MB) |
| `add_header ...` | `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy` cho file tĩnh. Helmet lo phần API |

**Vì sao `TRUST_PROXY=1`?** Backend thấy mọi request đến từ IP của Nginx. Nginx ghi IP thật vào `X-Forwarded-For`. `TRUST_PROXY=1` bảo Express tin đúng một lớp proxy, nên `req.ip` là IP thật, dùng cho rate limit và audit log. Đặt cao hơn số proxy thật thì client giả được header để né rate limit. Khi thêm reverse proxy HTTPS trên VPS (bước deploy), tăng lên `2`.

## 6. `docker-compose.yml`

| Service | Điểm chính |
|---------|------------|
| `postgres` | Image `postgres:17-alpine`, volume `pgdata`, healthcheck `pg_isready`, **không** có `ports` |
| `migrate` | Image target `migrate`, `restart: "no"`: chạy `prisma migrate deploy` mỗi lần `up` rồi thoát. Migration đã áp dụng thì bỏ qua |
| `backend` | `depends_on: migrate: service_completed_successfully`. Migration lỗi thì backend không chạy với schema cũ |
| `frontend` | `ports: "127.0.0.1:${APP_PORT}:8080"`, chờ backend `healthy` |

Cú pháp hay gặp:

- `${POSTGRES_PASSWORD:?thông báo}`: thiếu biến thì compose dừng ngay và in thông báo, không chạy với mật khẩu rỗng.
- `${APP_PORT:-8080}`: dùng 8080 nếu không đặt.
- `x-database-url: &database-url ...` và `*database-url`: anchor của YAML, viết chuỗi kết nối một lần rồi dùng lại.
- `restart: unless-stopped`: Docker tự khởi động lại container khi nó chết hoặc khi máy khởi động lại, trừ khi bạn đã `stop` nó.
- `127.0.0.1:8080:8080`: chỉ máy này truy cập được. Viết `8080:8080` sẽ mở cho cả mạng LAN (và Internet nếu là VPS).

Mật khẩu PostgreSQL nằm trong `DATABASE_URL`, nên dùng chuỗi hex để không phải mã hóa ký tự như `@`, `/`, `#`.

## 7. Refresh token trong cookie httpOnly

Từ bước này, refresh token **không còn trong body JSON hay localStorage**. Backend đặt cookie:

```
Set-Cookie: wms_refresh=...; Max-Age=604800; Path=/api/v1/auth; HttpOnly; Secure; SameSite=Strict
```

| Thuộc tính | Ý nghĩa |
|------------|---------|
| `HttpOnly` | JavaScript của trang không đọc được, kể cả mã bị chèn qua XSS |
| `Secure` | Chỉ gửi qua HTTPS. Trình duyệt coi `http://localhost` là an toàn nên chạy thử trên máy vẫn được |
| `SameSite=Strict` | Trang web khác không khiến trình duyệt gửi kèm cookie này (chống CSRF) |
| `Path=/api/v1/auth` | Chỉ gửi kèm request tới các endpoint auth, không gửi theo mọi request API |

`COOKIE_SECURE` mặc định `true` ở production, `false` khi dev. Chỉ đặt `false` khi thử bằng `http://<IP LAN>`; khi chạy thật phải có HTTPS. Access token (15 phút) vẫn ở localStorage để các tab dùng chung.

## 8. Gỡ lỗi thường gặp

| Hiện tượng | Xem |
|------------|-----|
| `required variable POSTGRES_PASSWORD is missing` | Chưa tạo `.env.docker` hoặc chạy `docker compose` thiếu `--env-file .env.docker` |
| `migrate` exited (1) | `docker compose --env-file .env.docker logs migrate` |
| backend không `healthy` | `logs backend`: secret yếu (`Insecure configuration`), sai `DATABASE_URL` |
| Đăng nhập xong vẫn bị đá ra | Mở bằng IP/tên miền http không phải localhost mà `COOKIE_SECURE=true`: trình duyệt bỏ cookie |
| Cổng 8080 bận | Đổi `APP_PORT` và `APP_ORIGIN` trong `.env.docker` |
| Đổi `.env.docker` mà không có tác dụng | Chạy lại `npm run docker:up` để tạo lại container |
| Vào thử bên trong container | `docker compose --env-file .env.docker exec backend sh` |
| Xem DB | `docker compose --env-file .env.docker exec postgres psql -U wms -d wms` |

## 9. Đã kiểm chứng (bước 10)

| Kiểm tra | Kết quả |
|----------|---------|
| `up --wait`: postgres → migrate (exit 0) → backend healthy → frontend healthy | ✅ |
| `docker:seed` ở production tạo Admin từ `SEED_ADMIN_*`; `seed-demo` bị từ chối | ✅ |
| 19 kịch bản trình duyệt qua `http://localhost:<APP_PORT>`, access token 15 giây | 19/19 |
| Hai tab cùng làm mới token: không bị đăng xuất, cookie xoay vòng, `document.cookie` không thấy token | ✅ |
| Đăng xuất xóa cookie | ✅ |
| Tắt PostgreSQL: `/health/ready` 503, `/health` 200; bật lại sau ~8 giây trả 200 | ✅ |
| Tạo lại container backend: Nginx vẫn gọi được | ✅ |
| `down` rồi `up`: dữ liệu còn | ✅ |
| Backend không truy cập được từ host; audit ghi IP client, không phải IP Nginx | ✅ |
| Log container không chứa token (`[REDACTED]`) | ✅ |
| Backend chạy bằng user `node`; image không có jest | ✅ |

Còn để sau: image backend vẫn chứa CLI `prisma` (~85 MB, npm cài nó như optional peer của `@prisma/client`); chưa có HTTPS, backup DB, CI. Phần deploy lên VPS ở bước 11.
