# Telegram – Backend

## Overview

Backend-only notifier: client Bot API, formatter HTML, hook trên 4 service phiếu, cron digest.

## Purpose

Hướng dẫn file nào làm gì và chỗ gắn hook.

## Scope

`backend/src/modules/telegram/` + hook trong goods-receipt / goods-issue / stock-take / stock-adjustment + `server.js` start job.

## Workflow

### Hook phiếu

```javascript
const mapped = mapReceipt(confirmed);
telegramService.afterConfirm('goods-receipt', mapped);
return mapped;
```

`afterConfirm`:

1. `notifyConfirmed`
2. Nếu `goods-issue` → `notifyLowStock` toàn bộ dòng
3. Nếu `stock-adjustment` → `notifyLowStock` chỉ dòng `DECREASE`

### Digest

`startTelegramJobs()` sau `listen`. Cron mặc định `0 7 * * *`, timezone `Asia/Ho_Chi_Minh`, `noOverlap: true`.

## Business Rules

Implemented in service — xem [analysis.md](./analysis.md).

## Technical Design

| File | Notes |
|------|-------|
| telegram.client.js | fetch + AbortController 8s |
| telegram.formatter.js | `DOCUMENT_META`, escapeHtml |
| telegram.service.js | `safeSend`, never throw to caller |
| telegram.digest.js | overview + yesterday counts |
| telegram.job.js | skip test / chưa cấu hình / cron invalid |
| telegram.datetime.js | `getZonedDayRange` |

Env (`backend/src/config/env.js`): `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `TELEGRAM_DIGEST_CRON`, `TELEGRAM_TIMEZONE`.

Dependency: `node-cron`.

## API / Database

Không route. Không Prisma model.

## Validation

Zod optional strings cho token/chat. Cron validate bằng `cron.validate`.

## Security

Secrets chỉ env. HTML escape tránh inject markup vào tin.

## Error Handling

Pino `warn` với context `{ type, action, code }`.

## Examples

Thiếu token → `isEnabled() === false` → `{ skipped: true }`.

## Design Decisions

```text
Decision: fetch native (Node 20), không Telegraf/Grammy.
Reason: Chỉ outbound sendMessage.
Advantages: Ít dependency.
Trade-offs: Không có inbound update parser.
```

## Notes

Tests trong `__tests__/`. Job test khẳng định `startTelegramJobs()` = `null` khi `NODE_ENV=test`.

## Checklist

- [x] Client timeout
- [x] Hook 4 module
- [x] Cron skip test
- [x] Env optional
