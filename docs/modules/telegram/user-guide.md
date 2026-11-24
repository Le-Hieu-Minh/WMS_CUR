# Telegram – Hướng dẫn cấu hình

## Overview

Hướng dẫn tạo bot và nhận tin WMS trên nhóm Telegram.

## Purpose

Giúp admin bật kênh thông báo trong vài phút.

## Scope

Setup BotFather + `.env`. Không có menu trong WMS.

## Workflow

1. Mở Telegram, chat với [@BotFather](https://t.me/BotFather).
2. `/newbot` → đặt tên → copy **token**.
3. Tạo nhóm (hoặc dùng nhóm sẵn), **Add** bot vào nhóm.
4. Gửi một tin bất kỳ trong nhóm.
5. Lấy `chat_id`:
   - Mở `https://api.telegram.org/bot<TOKEN>/getUpdates`
   - Đọc `message.chat.id` (nhóm thường là số **âm**, ví dụ `-1001234567890`)
6. Điền vào `backend/.env`:

```env
TELEGRAM_BOT_TOKEN=123456:ABC...
TELEGRAM_CHAT_ID=-1001234567890
TELEGRAM_DIGEST_CRON=0 7 * * *
TELEGRAM_TIMEZONE=Asia/Ho_Chi_Minh
```

7. Restart backend (`npm run dev` hoặc process production).
8. Xác nhận một phiếu nháp trên WMS → nhóm phải nhận tin.

## Business Rules

- Để trống token hoặc chat_id → bot tắt, WMS vẫn chạy bình thường.
- Digest mặc định **07:00 giờ Việt Nam**.
- Hủy phiếu trên UI (phiếu nháp) cũng gửi tin.

## Technical Design

N/A cho end user.

## API / Database

N/A.

## Validation

Token sai / bot chưa được add vào nhóm → không có tin; kiểm tra log backend `Telegram notify failed`.

## Security

Không chia sẻ token bot. Revoke token trên BotFather nếu lộ.

## Error Handling

Không thấy tin:

1. Bot đã vào nhóm chưa?
2. `chat_id` đúng (số âm với nhóm)?
3. Backend đã restart sau khi sửa `.env`?

## Examples

Sau khi confirm phiếu nhập: tin "✅ Xác nhận phiếu nhập" với mã phiếu và kho.

Mỗi sáng: tin "📊 Báo cáo kho" với tồn, phiếu hôm qua, tồn thấp.

## Design Decisions

N/A.

## Notes

Bot không trả lời tin nhắn bạn gửi trong nhóm.

## Checklist

- [x] BotFather
- [x] chat_id
- [x] .env + restart
- [x] Cách kiểm tra
