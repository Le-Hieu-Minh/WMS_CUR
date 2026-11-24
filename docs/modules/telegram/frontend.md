# Telegram – Frontend

## Overview

Không có màn hình, route, hay setting UI cho Telegram.

## Purpose

Ghi rõ FE không thay đổi trong MVP notifier.

## Scope

Ngoài phạm vi: form chat_id, toggle bot, xem lịch sử tin.

## Workflow

User thao tác phiếu trên các trang GR/GI/ST/SA hiện có → backend tự gửi Telegram.

## Business Rules

N/A trên FE.

## Technical Design

N/A. Không thêm `telegramApi.js` hay permission gate.

## API / Database

N/A.

## Validation

N/A.

## Security

N/A.

## Error Handling

Lỗi Telegram không hiện toast trên UI (cố ý).

## Examples

N/A.

## Design Decisions

```text
Decision: Zero frontend.
Reason: Một chat vận hành cấu hình bằng .env.
Trade-offs: User không tự đăng ký nhận tin.
```

## Notes

Tương lai: trang Settings nếu cần nhiều nhóm.

## Checklist

- [x] Nêu rõ không có UI
