# Telegram – Phân tích nghiệp vụ

## Overview

Phân tích sự kiện cần đẩy lên Telegram và nguồn dữ liệu từng loại tin.

## Purpose

Định nghĩa trigger, payload tin, và quy tắc "không làm hỏng phiếu".

## Scope

Notifier sau thao tác kho + digest định kỳ. Không workflow duyệt phiếu.

## Workflow

```mermaid
flowchart TB
  subgraph triggers [Trigger]
    C[Confirm GR/GI/ST/SA]
    X[Cancel DRAFT]
    L[Low stock sau GI / SA decrease]
    D[Cron 07:00]
  end
  subgraph send [Gửi]
    F[Format HTML]
    T[Bot API sendMessage]
  end
  triggers --> F --> T
```

### User Story

| ID | Story |
|----|-------|
| TG-01 | Là quản lý, tôi nhận tin khi phiếu được xác nhận để biết kho vừa thay đổi |
| TG-02 | Là quản lý, tôi nhận tin khi phiếu nháp bị hủy |
| TG-03 | Là quản lý, tôi được cảnh báo nếu xuất/giảm tồn làm SP ≤ minStock |
| TG-04 | Là quản lý, mỗi sáng tôi nhận tóm tắt KPI và tồn thấp |

## Business Rules

| Sự kiện | Nguồn | Ghi chú |
|---------|-------|---------|
| Confirm nhập/xuất/KK/ĐC | Document đã map (warehouse, items, confirmedBy) | Không query thêm |
| Cancel | Document DRAFT → CANCELLED | Chỉ nháp |
| Low stock | `inventoryRepository.findMany` theo warehouse + productIds | Một tin liệt kê |
| Digest | `dashboardService.getOverview` + count `confirmedAt` hôm qua | Không sửa `startOfDay` dashboard |

## Technical Design

Hook đặt **sau** `$transaction` và `auditService.log`, trước `return`.

## API / Database

Không có. Dữ liệu đọc từ bảng phiếu / inventory / dashboard hiện có.

## Validation

Document type thuộc `goods-receipt` \| `goods-issue` \| `stock-take` \| `stock-adjustment`.

## Security

Không gửi giá vốn chi tiết từng dòng trên tin sự kiện (digest có tổng giá trị tồn).

## Error Handling

Telegram down → phiếu vẫn CONFIRMED; chỉ mất tin.

## Examples

Xuất 3 SP, 1 SP còn 5 / min 20 → tin confirm + tin "Tồn thấp sau xuất" với 1 dòng.

## Design Decisions

```text
Decision: Digest lấy KPI từ dashboard, phiếu hôm qua theo confirmedAt + timezone VN.
Reason: Tránh đếm "hôm nay" lúc 07:00 (gần như luôn 0).
Advantages: Phản ánh ca làm việc ngày trước.
Trade-offs: Không dùng receiptDate/issueDate (có thể khác ngày confirm).
```

## Notes

`cancel` không nhận `userId` ở service hiện tại — tin hủy không có tên người hủy.

## Checklist

- [x] Trigger list
- [x] User stories
- [x] BR nguồn dữ liệu
- [x] Design Decisions
