# Inventory – Phân tích nghiệp vụ

## Overview

Phân tích module **Tồn kho** — read model từ `inventory_lots` (nguồn ghi) và `inventories` (aggregate sync), không phải module chứng từ.

## Purpose

Làm rõ ai được phép đọc tồn và **module nào được phép ghi**.

## Scope

Read model + internal write API qua repository.

## Workflow

### Ai cập nhật tồn?

| Module | Hàm (primary) | Khi nào |
|--------|---------------|---------|
| Goods Receipt | `increaseLot` | Confirm phiếu nhập (theo lô + HSD) |
| Goods Issue | `decreaseLotFefo` | Confirm phiếu xuất (FEFO, chặn lô hết hạn) |
| Stock Take | `setLotQuantity` | Confirm kiểm kê (ghi đè số đếm theo lô) |
| Stock Adjustment | `increaseLot` / `decreaseStock` / `decreaseLotFefo` | Confirm điều chỉnh +/- |

Mỗi mutation lô gọi `syncAggregate` → cập nhật `inventories.quantity` = SUM các lô. Wrapper `increaseStock` / `decreaseStock` / `setStock` vẫn tồn tại (default lot) nhưng module chứng từ dùng trực tiếp lot methods.

```text
User → Không sửa inventories trực tiếp
User → Tạo/chỉnh DRAFT → Confirm document → inventory thay đổi
```

## Business Rules

| ID | Quy tắc |
|----|---------|
| BR-INV01 | quantity >= 0 (app enforced trên lô và aggregate) |
| BR-INV02 | Aggregate: một row per warehouse+product; lô: unique warehouse+product+lotCode |
| BR-INV03 | Giá trị tồn dùng costPrice master, không weighted avg từ GR |
| BR-INV04 | Low stock = quantity <= minStock |

## Technical Design

`inventory_lots` là nguồn ghi; `inventories` là snapshot tổng hợp (warehouse × product).

## API / Database (nếu có)

Public: GET `/inventories` (tổng hợp), GET `/inventories/lots` (theo lô + filter HSD).

## Validation

Filter warehouseId, productId UUID; lowStock boolean string.

## Security

Read permission only for external API.

## Error Handling

N/A mutation qua inventory module.

## Examples

| Story | Priority |
|-------|----------|
| INV-01 | Xem tồn all kho | Must |
| INV-02 | Lọc theo kho | Must |
| INV-03 | Lọc sắp hết | Must |
| INV-04 | Search SP/kho | Must |

## Design Decisions

| # | Quyết định | Trade-off |
|---|------------|-----------|
| DD-INV01 | No direct edit UI | Đúng audit trail |
| DD-INV02 | No movement table MVP | Đơn giản; khó replay ledger |
| DD-INV03 | costPrice for value | Không phản ánh FIFO thực tế |

## Notes

Dashboard aggregate all inventories for totalStockQty/Value.

## Checklist

- [x] Writers documented
- [x] Read-only scope clear
- [ ] Movement ledger (future)
