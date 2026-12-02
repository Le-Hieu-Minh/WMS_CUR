# Sprint 3 – Docs / Test / Deploy

## Overview

Checklist hoàn thiện Definition of Done Sprint 3: tài liệu, kiểm thử và triển khai production cho WMS.

## Purpose

Hướng dẫn team đóng sprint với chất lượng deploy-ready.

## Scope

Documentation, testing, deployment MVP (PostgreSQL + Node backend + static frontend). Không bao gồm Kubernetes enterprise.

Chạy bằng Docker (PostgreSQL + migrate + backend + Nginx): [docker.md](./docker.md). Deploy lên Render (PaaS, Blueprint `render.yaml`): [render.md](./render.md).

## Workflow

```mermaid
flowchart LR
    A[Docs complete] --> B[Tests pass]
    B --> C[Migrate + Seed prod]
    C --> D[Build FE + BE]
    D --> E[Health + Smoke]
    E --> F[Go-live]
```

## Business Rules

DoD Sprint 3:

- 4 module nghiệp vụ hoàn thành theo DoD nội bộ
- Báo cáo export Excel + PDF
- Audit log ghi sự kiện then chốt (confirm ST/SA/GR/GI, auth, user/role CRUD)
- Tài liệu + hướng dẫn chạy production

## Technical Design

### Documentation checklist

| Hạng mục | Trạng thái |
|----------|------------|
| Docs 4 module Sprint 3 (README, analysis, api, database, frontend, backend, user-guide, developer-guide) | ✅ |
| Cập nhật `docs/README.md` + `docs/02-sprint-plan.md` | ✅ |
| Swagger tags cho tất cả module (endpoint chi tiết: Auth + Upload) | ✅ |
| README root: env, migrate, seed, deploy scripts | ✅ |

### Testing checklist

| Loại | Nội dung | Trạng thái |
|------|----------|------------|
| Unit | Validation + service helpers (ST/SA/report/audit/prisma/user/role master data) | ✅ |
| Integration | Auth → User → GR → GI → ST → SA → Report → Audit (`npm run test:integration`) | ✅ |
| FE | schemas + critical forms (stockTakeSchema, stockAdjustmentSchema) | ✅ |
| Smoke E2E | login → GR confirm → GI confirm → ST → SA → Report export → Audit list | ⬜ Manual |

Chạy backend tests:

```bash
cd backend
npm test
```

Integration cần `backend/.env.test` với `TEST_DATABASE_URL` trỏ tới DB riêng, tên chứa từ `test` và khác `DATABASE_URL`. Test xóa toàn bộ bảng nên sẽ từ chối chạy nếu thiếu điều kiện này:

```bash
npm run test:integration
```

### Deploy architecture (MVP)

| Thành phần | Gợi ý |
|------------|--------|
| PostgreSQL | Supabase / Neon / Railway hoặc VPS |
| Backend | Railway / Render / VPS (Node 20+) |
| Frontend | Vercel / Cloudflare Pages / Nginx static |
| Object storage | Cloudflare R2 (scaffold sẵn nếu dùng) |

### Biến môi trường

| Biến | Mô tả |
|------|-------|
| DATABASE_URL | PostgreSQL connection string |
| JWT_ACCESS_SECRET, JWT_REFRESH_SECRET | Hai chuỗi ngẫu nhiên khác nhau (`openssl rand -hex 32`); secret yếu thì server không khởi động |
| TRUST_PROXY | Số lớp proxy phía trước backend (Nginx = 1); sai thì rate limit tính nhầm IP |
| COOKIE_SECURE | Mặc định `true` ở production: cookie refresh token chỉ đi qua HTTPS |
| RATE_LIMIT_MAX | Số request mỗi 15 phút, tính theo user (hoặc IP nếu chưa đăng nhập) |
| SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD | Chỉ cần khi seed Admin đầu tiên |
| CORS_ORIGIN | URL frontend production |
| VITE_API_BASE_URL | FE → API (build time). Nên để frontend và API cùng site (Nginx proxy `/api`, như Docker): cookie `SameSite=Strict` không đi giữa hai site khác nhau |
| R2_* | Nếu bật upload file |

## API / Database

### Bước deploy tối thiểu

1. `npm run db:migrate:deploy` (baseline: `20260808000000_init`; `20261124000000_backfill_legacy_lots` chuyển tồn cũ chưa có lô sang lô `DEFAULT`)
2. `npm run db:seed` — roles, permissions, Admin đầu tiên. Bắt buộc đặt `SEED_ADMIN_EMAIL` và `SEED_ADMIN_PASSWORD`; chạy lại không ghi đè. Phải chạy lại khi phiên bản mới thêm quyền (ví dụ `:confirm`), nếu không sẽ không ai xác nhận được phiếu. Không chạy `db:seed:demo` trên production
3. Start backend: `npm run start` (hoặc PM2/systemd)
4. Build frontend: `npm run build` → deploy `frontend/dist/`
5. Trỏ `VITE_API_BASE_URL` tới API production
6. Health check: `GET /api/v1/health` (process sống), `GET /api/v1/health/ready` (có DB, 503 nếu không)
7. Login admin seed → smoke Sprint 3 flow

DB đã có từ `db:push`: `cd backend && npx prisma migrate resolve --applied 20260808000000_init` rồi mới `migrate deploy` trên môi trường mới.

### Post-deploy verify

| Kiểm tra | Kỳ vọng |
|----------|---------|
| Health | 200 OK |
| ST confirm | Inventory cập nhật counted_qty |
| SA DECREASE vượt tồn | 409 |
| Report export | File .xlsx / .pdf tải được |
| Audit | Row USER_* / ROLE_* / GOODS_RECEIPT_CONFIRM xuất hiện |

## Validation

Chạy migration trên staging trước prod. Không commit `.env` secrets.

## Security

HTTPS bắt buộc production. Rotate JWT secrets. CORS chỉ whitelist FE domain. Principle least privilege trên DB user.

## Error Handling

Rollback deploy: giữ backup DB trước migrate. PM2/systemd restart policy cho backend.

## Examples

Railway: connect Postgres plugin → set env → deploy from GitHub → run migrate in deploy command.

## Design Decisions

| Quyết định | Lý do |
|------------|-------|
| Managed Postgres | Giảm ops cho MVP cá nhân |
| Static FE + API riêng | Chuẩn SPA |
| migrate deploy vs db push | migrate cho prod an toàn |

## Notes

- File mẫu env test: `backend/.env.test.example`
- Integration scaffold: `backend/src/__tests__/integration/`
- Deploy sprint 3 có thể thực hiện sau khi test xanh

## Checklist

### Docs
- [x] Module docs Sprint 3 rewritten
- [x] Root docs index + sprint plan
- [x] Swagger tags (all modules)

### Test
- [x] Unit validation + core service tests
- [x] Integration P0 (Auth/User/GR/GI/ST/SA/Report/Audit)
- [x] FE schema tests
- [ ] Manual smoke script (post-deploy)

### Deploy
- [ ] Staging environment
- [ ] Prod migrate + seed
- [ ] FE build + CDN
- [ ] Monitoring / logs
- [ ] Backup schedule
