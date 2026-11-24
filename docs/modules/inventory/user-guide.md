# Inventory – Hướng dẫn sử dụng

## Overview

Hướng dẫn xem **Tồn kho** trên WMS. Đây là màn **tra cứu**, không chỉnh sửa trực tiếp.

## Purpose

Giúp user biết tồn hiện tại và cách tồn thay đổi qua phiếu nhập/xuất.

## Scope

Mọi user có quyền `inventory:read`.

## Workflow

### Xem tồn

1. Menu **Tồn kho** (`/inventories`).
2. Chọn chế độ hiển thị:
   - **Tổng hợp** — tồn gộp theo kho × sản phẩm (bảng `inventories`).
   - **Theo lô** — chi tiết từng lô: mã lô, HSD, số lượng, trạng thái HSD.
3. (Tuỳ chọn) Gõ tìm theo mã/tên SP, kho hoặc mã lô.
4. Chọn **Kho** hoặc **Tất cả kho**.
5. **Tổng hợp:** bộ lọc **Sắp hết** (tồn ≤ minStock trên master SP).
6. **Theo lô:** bộ lọc **HSD** — *Tất cả HSD* / *Sắp hết hạn* / *Đã hết hạn* (theo `expiryAlertDays` trên SP).

### Tồn thay đổi như thế nào?

| Muốn | Làm gì |
|------|--------|
| Tăng tồn | **Nhập kho** → Xác nhận phiếu nhập |
| Giảm tồn | **Xuất kho** → Xác nhận phiếu xuất (đủ tồn) |
| Điều chỉnh | Module **Kiểm kê** / **Điều chỉnh tồn** (Sprint khác) |

```mermaid
flowchart TD
    A[Màn Tồn kho] -->|Chỉ xem| B[Không sửa trực tiếp]
    C[Phiếu nhập/xuất Confirm] --> D[Cập nhật tồn]
    D --> A
```

## Business Rules

| Hiển thị | Ý nghĩa |
|----------|---------|
| Số tồn (Tổng hợp) | Tổng số lượng thực tế = SUM các lô |
| Mã lô / HSD (Theo lô) | Chi tiết lô và hạn sử dụng |
| Min | Ngưỡng cảnh báo trên master SP (chế độ Tổng hợp) |
| Giá trị tồn | Tồn × giá vốn (costPrice) |
| Sắp hết | Tồn ≤ Min (Tổng hợp) |
| Badge HSD | OK / Sắp hết hạn / Hết hạn (Theo lô) |

## Technical Design

Bảng read-only; badge màu cho low stock.

## API / Database (nếu có)

N/A end user.

## Validation

N/A — không nhập liệu.

## Security

Cần quyền `inventory:read`.

## Error Handling

Không tải được → refresh trang hoặc liên hệ IT.

## Examples

Trước khi xuất 50 thùng: lọc kho + SP → kiểm tra tồn ≥ 50.

## Design Decisions

Không cho sửa tồn tay — tránh lệch sổ và thiếu audit.

## Notes

SP chưa từng nhập có thể không có dòng tồn (coi như 0).

## Checklist (user)

- [ ] Hiểu tồn chỉ đổi qua phiếu
- [ ] Dùng filter sắp hết định kỳ
- [ ] Đối chiếu trước khi xuất lớn
