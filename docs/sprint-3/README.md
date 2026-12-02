# Sprint 3 – Control & Reporting

## Overview

Sprint 3 hoàn thiện **kiểm soát tồn kho** (Stock Take, Stock Adjustment), **nhật ký hoạt động** (Audit Log) và **báo cáo xuất file** (Report). Code đã triển khai; deploy production theo [deploy.md](./deploy.md).

## Purpose

Đóng vòng quản lý kho: đối chiếu tồn (ST) → điều chỉnh lệch (SA) → truy vết (Audit) → báo cáo (Report).

## Scope

| Module | Trạng thái |
|--------|------------|
| Stock Take | ✅ Backend + FE |
| Stock Adjustment | ✅ Backend + FE |
| Audit Log | ✅ Read API + FE + ghi từ ST/SA/GR/GI/Auth/User/Role |
| Report | ✅ 6 loại + Excel/PDF |
| Deploy | 🐳 Docker chạy được trên máy ([docker.md](./docker.md)); Render: Blueprint sẵn sàng, chưa deploy ([render.md](./render.md)); VPS chưa làm |

**Trong phạm vi Lot/HSD (đã code):** SP `trackExpiry`, `inventory_lots`, GR nhập lô, GI FEFO, ST/SA theo lô, Inventory view lô.

**Ngoài phạm vi Sprint 3:** Approval workflow, Serial number, Barcode, Multi-company, Realtime, AI, Production deploy.

## Workflow

```mermaid
flowchart TD
    subgraph Sprint3
        ST[Stock Take]
        SA[Stock Adjustment]
        AL[Audit Log]
        RP[Report]
    end
    LOT[(inventory_lots)]
    ST -->|confirm setLotQuantity| LOT
    SA -->|confirm increaseLot / decreaseStock / decreaseLotFefo| LOT
    LOT -->|syncAggregate| INV[(inventories)]
    ST --> AL
    SA --> AL
    INV --> RP
    ST --> RP
    SA --> RP
```

## Business Rules

| # | Quy tắc chung |
|---|---------------|
| 1 | Tồn ghi tại `inventory_lots`; `inventories` là aggregate sync (warehouse + product) |
| 2 | Chứng từ ST/SA: DRAFT → CONFIRMED / CANCELLED |
| 3 | Chỉ **Confirm** thay đổi tồn (transaction) |
| 4 | Không sửa/hủy phiếu CONFIRMED (MVP) |
| 5 | ST: system_qty snapshot; confirm → counted_qty |
| 6 | SA: INCREASE/DECREASE; DECREASE không âm tồn |
| 7 | Audit: append-only read model |
| 8 | Report: GR/GI/ST/SA chỉ CONFIRMED |

## Technical Design

### Thứ tự triển khai khuyến nghị

| # | Module | Lý do |
|---|--------|-------|
| 1 | Stock Take | Chuẩn hóa tồn thực tế |
| 2 | Stock Adjustment | Xử lý lệch/hư/mất |
| 3 | Audit Log | Ghi confirm nhạy cảm |
| 4 | Report | Phụ thuộc dữ liệu ST/SA |
| 5 | Docs / Test / Deploy | DoD |

### Permissions

```
stock-take:read|create|update|delete|confirm
stock-adjustment:read|create|update|delete|confirm
report:read|export
audit-log:read
```

Staff: `:read` và lập nháp phiếu nhập/xuất/kiểm kê; Manager/Admin: đủ quyền nghiệp vụ, gồm `:confirm`.

## API / Database

| Module | Base path |
|--------|-----------|
| Stock Take | `/api/v1/stock-takes` |
| Stock Adjustment | `/api/v1/stock-adjustments` |
| Audit Log | `/api/v1/audit-logs` |
| Report | `/api/v1/reports/:type` |

Prisma models: StockTake, StockTakeItem, StockAdjustment, StockAdjustmentItem, AuditLog.

## Validation

Zod trên ST/SA routes; Report type regex trên route; Audit list query validated.

## Security

JWT toàn bộ Sprint 3 API. Export report tách permission `report:export`. Audit read-only API.

## Error Handling

409 conflict: phiếu không DRAFT, DECREASE không đủ tồn. Audit write fail không rollback nghiệp vụ.

## Examples

Smoke flow: Login → GR confirm → GI confirm → ST confirm → SA confirm → Report export Excel → Audit list filter module stock-take.

## Design Decisions

| Quyết định | Lý do |
|------------|-------|
| Pattern document giống GR/GI | Giảm cognitive load |
| Audit best-effort | Uptime ưu tiên |
| Report không materialized views | MVP simplicity |
| Deploy tách sprint | Code ready trước hạ tầng |

## Notes

Tài liệu module chi tiết:

- [Stock Take](../modules/stock-take/README.md)
- [Stock Adjustment](../modules/stock-adjustment/README.md)
- [Audit Log](../modules/audit-log/README.md)
- [Report](../modules/report/README.md)

Deploy: [deploy.md](./deploy.md)

## Checklist

- [x] 4 module nghiệp vụ code
- [x] Docs module Sprint 3
- [x] Integration test P0 đầy đủ (Auth/User/GR/GI + ST/SA/Report/Audit)
- [ ] Swagger đủ endpoint
- [ ] Production deploy
- [ ] Cập nhật docs/README.md + sprint plan
