# Module Telegram (thông báo một chiều)

## Overview

Module **Telegram** gửi tin nhắn một chiều tới một nhóm/chat cố định khi phiếu kho được xác nhận hoặc hủy, khi tồn thấp sau xuất/giảm tồn, và báo cáo tóm tắt mỗi sáng.

| Thuộc tính | Giá trị |
|------------|---------|
| Sprint | Sau Sprint 3 (mở rộng) |
| Trạng thái | ✅ Đã triển khai |
| Base path | Không có HTTP API công khai |
| FE route | Không có |

## Purpose

Đưa sự kiện kho và KPI digest tới người quản lý trên Telegram mà không cần mở WMS.

## Scope

| Trong phạm vi | Ngoài phạm vi |
|---------------|---------------|
| `sendMessage` tới 1 chat trong `.env` | Lệnh `/start`, webhook, bot tương tác |
| Confirm / cancel GR, GI, ST, SA | Email, SMS, Slack, push |
| Cảnh báo tồn thấp sau xuất / điều chỉnh giảm | UI cấu hình chat_id |
| Digest 07:00 `Asia/Ho_Chi_Minh` | Lưu lịch sử tin, multi-tenant |

## Workflow

```text
Confirm/Cancel phiếu (sau transaction + audit)
  → telegramService.afterConfirm / afterCancel
  → format HTML → Telegram Bot API
  → lỗi Telegram chỉ log, không fail phiếu

07:00 (cron, timezone VN)
  → dashboard overview + đếm phiếu hôm qua
  → gửi digest
```

```mermaid
flowchart LR
  confirm[Confirm_or_Cancel] --> hook[telegram.service]
  cron[node_cron_07h] --> digest[telegram.digest]
  hook --> client[telegram.client]
  digest --> client
  client --> api[Telegram_Bot_API]
  api --> chat[Nhom_chat_env]
```

## Business Rules

| ID | Quy tắc |
|----|---------|
| BR-TG01 | Bật khi có cả `TELEGRAM_BOT_TOKEN` và `TELEGRAM_CHAT_ID`; thiếu một trong hai → bỏ qua im lặng |
| BR-TG02 | Gửi sau khi nghiệp vụ thành công; lỗi Telegram không rollback / không trả lỗi API |
| BR-TG03 | Hủy phiếu = hủy **DRAFT** (`assertDraft`); tin ghi "hủy phiếu nháp" |
| BR-TG04 | Tồn thấp: `quantity <= minStock` trên các SP vừa xuất hoặc điều chỉnh **DECREASE** |
| BR-TG05 | Digest đếm phiếu `CONFIRMED` theo `confirmedAt` của **hôm qua** (timezone cấu hình) |
| BR-TG06 | Cron không chạy khi `NODE_ENV=test` hoặc bot chưa cấu hình |

## Technical Design

| File | Vai trò |
|------|---------|
| `telegram.client.js` | `isEnabled`, `sendMessage` (timeout 8s) |
| `telegram.formatter.js` | HTML tiếng Việt, escape `& < >` |
| `telegram.service.js` | notify + hook `afterConfirm` / `afterCancel` |
| `telegram.digest.js` | KPI dashboard + count hôm qua |
| `telegram.job.js` | `node-cron` |
| `telegram.datetime.js` | Mốc ngày theo timezone |

## API / Database (nếu có)

Không có REST API, không có bảng DB. Xem [api.md](./api.md), [database.md](./database.md), [frontend.md](./frontend.md).

## Validation

Biến môi trường optional trong `env.js`. Cron expression không hợp lệ → log warn, không start job.

## Security

Token bot chỉ nằm trong `.env`. Không expose token qua API. Chat nhận tin là kênh vận hành — không gửi mật khẩu / JWT.

## Error Handling

`safeSend` bắt lỗi fetch / Telegram API → Pino warn. `afterConfirm` / `afterCancel` fire-and-forget (`void`).

## Examples

Xác nhận `GR-2026-00012` → tin "✅ Xác nhận phiếu nhập" kèm kho, NCC, SL, người xác nhận.

## Design Decisions

```text
Decision: Notifier một chiều qua Bot API + env chat_id, không UI/DB.
Reason: MVP nhanh, một nhóm quản lý, tái sử dụng dashboard.
Advantages: Ít bề mặt tấn công, không fail nghiệp vụ.
Trade-offs: Đổi nhóm phải sửa .env và restart; không có lệnh tương tác.
```

## Notes

Tests: `backend/src/modules/telegram/__tests__/`.

## Checklist

- [x] Client + formatter + service + digest + cron
- [x] Hook GR / GI / ST / SA
- [x] Tồn thấp sau xuất / giảm tồn
- [x] Unit test
- [x] Docs module

## Tài liệu con

[analysis](./analysis.md) · [api.md](./api.md) · [database.md](./database.md) · [frontend](./frontend.md) · [backend](./backend.md) · [user-guide](./user-guide.md) · [developer-guide](./developer-guide.md)
