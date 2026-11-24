# Telegram – Database

## Overview

Không có bảng / migration / Prisma model cho Telegram.

## Purpose

Tránh hiểu nhầm rằng chat_id hoặc lịch sử tin được persist.

## Scope

Đọc dữ liệu hiện có (phiếu, inventory, dashboard aggregates). Không ghi bảng notification.

## Workflow

N/A — không INSERT notification.

## Business Rules

Cấu hình kênh nằm ở biến môi trường, không ở DB.

## Technical Design

Digest `count` trên `goods_receipts`, `goods_issues`, `stock_takes`, `stock_adjustments` với `status = CONFIRMED` và `confirmedAt` trong khoảng ngày timezone.

Low stock đọc `inventories` + `products.minStock`.

## API / Database

Không schema mới. ERD tổng: [wms-database.md](../../wms-database.md).

## Validation

N/A.

## Security

N/A.

## Error Handling

Lỗi query digest → `sendDailyDigest` log warn, không crash process.

## Examples

N/A.

## Design Decisions

```text
Decision: Không lưu delivery log.
Reason: MVP; Pino đủ để debug.
Trade-offs: Không tra được "tin nào đã gửi" trong UI.
```

## Notes

Nếu sau này cần multi-chat, lúc đó mới thêm bảng subscriber.

## Checklist

- [x] Xác nhận không có bảng mới
