# Telegram – Hướng dẫn developer

## Overview

Cách gắn notify cho sự kiện mới và chạy test.

## Purpose

Mở rộng notifier mà không phá phiếu kho.

## Scope

Hook pattern, formatter, cron. Không inbound bot.

## Workflow

### Thêm loại phiếu mới

1. Thêm meta trong `DOCUMENT_META` (`telegram.formatter.js`).
2. Gọi sau thành công:

```javascript
telegramService.afterConfirm('my-type', mapped);
telegramService.afterCancel('my-type', mapped);
```

3. Nếu cần low-stock, mở rộng `afterConfirm` (hiện chỉ GI + SA decrease).
4. Bổ sung test formatter.

### Đổi giờ digest

Sửa `TELEGRAM_DIGEST_CRON` / `TELEGRAM_TIMEZONE` — không cần code.

### Chạy test

```bash
cd backend
node --experimental-vm-modules ../node_modules/jest/bin/jest.js src/modules/telegram
```

Hoặc `npm run test -w wms-backend -- src/modules/telegram` (Jest hoisted ở root workspace).

## Business Rules

Mọi hàm public của `telegramService` phải nuốt lỗi Telegram. Không `throw` về service phiếu.

## Technical Design

`safeSend` là điểm duy nhất gọi `sendMessage` từ service (trừ skip `isEnabled`).

Timezone helpers: `getZonedDayRange(timeZone, dayOffset, now)` — `dayOffset = -1` là hôm qua.

## API / Database

N/A.

## Validation

Khi thêm env, giữ **optional** để CI/local không cấu hình bot vẫn boot.

## Security

Không log full token. Không commit `.env`.

## Error Handling

Viết test: `fetch` reject → `notifyConfirmed` resolves `{ failed: true }`.

## Examples

Xem `__tests__/telegram.formatter.test.js` cho snapshot nội dung tin.

## Design Decisions

```text
Decision: afterConfirm fire-and-forget (void Promise).
Reason: Không chậm response confirm vì chờ Telegram.
Trade-offs: Test hook cần flush microtask (`setImmediate`).
```

## Notes

`node-cron` v4: `schedule(expr, fn, { timezone, noOverlap })`.

## Checklist

- [x] Pattern hook
- [x] Lệnh test
- [x] Quy tắc không throw
