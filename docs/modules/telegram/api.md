# Telegram – API

## Overview

Module Telegram **không** mở REST API công khai.

## Purpose

Ghi nhận contract: không có endpoint để gửi/test từ client.

## Scope

| Trong phạm vi | Ngoài phạm vi |
|---------------|---------------|
| Gọi Telegram Bot API nội bộ | `POST /telegram/test`, webhook inbound |

## Workflow

Backend gọi `https://api.telegram.org/bot{token}/sendMessage` — đây là API của Telegram, không phải WMS.

## Business Rules

Không thêm permission `telegram:*`. Không đăng ký route trong `routes/index.js`.

## Technical Design

Payload gửi đi:

| Field | Giá trị |
|-------|---------|
| `chat_id` | `TELEGRAM_CHAT_ID` |
| `text` | HTML đã escape |
| `parse_mode` | `HTML` |
| `disable_web_page_preview` | `true` |

## API / Database

N/A — không có resource WMS.

## Validation

N/A.

## Security

Token không xuất hiện trên Swagger hay response API.

## Error Handling

HTTP/Telegram error → exception trong client → service nuốt + log.

## Examples

Không có request WMS. Ví dụ Bot API (minh họa):

```json
{
  "chat_id": "-1001234567890",
  "text": "<b>✅ Xác nhận phiếu nhập</b>",
  "parse_mode": "HTML"
}
```

## Design Decisions

```text
Decision: Không làm endpoint test/admin.
Reason: Giảm bề mặt; verify bằng confirm phiếu hoặc restart + chờ digest.
Trade-offs: Setup lần đầu phải confirm một phiếu nháp hoặc chờ cron.
```

## Notes

Tương lai có thể thêm `POST /telegram/test` (admin) nếu cần smoke test.

## Checklist

- [x] Nêu rõ không có API WMS
- [x] Mô tả Bot API nội bộ
