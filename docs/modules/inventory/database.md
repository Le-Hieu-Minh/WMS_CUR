# Inventory – Database Schema

## Overview

Bảng **`inventory_lots`** (nguồn ghi) và **`inventories`** (aggregate sync) — tồn theo kho × sản phẩm × lô.

## Purpose

Schema reference và ràng buộc unique.

## Scope

Hai bảng tồn (`inventory_lots`, `inventories`); không bảng movement.

## Workflow

```text
INSERT/UPDATE inventory_lots triggered by:
  increaseLot | decreaseLotFefo | setLotQuantity (application)
→ syncAggregate recalculates inventories.quantity = SUM(lots)
Wrappers increaseStock/decreaseStock/setStock delegate to lot methods
Never direct user SQL in production
```

## Business Rules

| Rule | Implementation |
|------|----------------|
| Unique pair | @@unique([warehouseId, productId]) |
| quantity default 0 | @default(0) |
| No negative at DB | Application decreaseLotFefo / decreaseStock |

## Technical Design

```prisma
model InventoryLot {
  warehouseId String
  productId   String
  lotCode     String
  expiryDate  DateTime? @db.Date
  quantity    Decimal   @default(0) @db.Decimal(15, 3)
  receivedAt  DateTime
  @@unique([warehouseId, productId, lotCode])
  @@map("inventory_lots")
}

model Inventory {
  warehouseId String
  productId   String
  quantity    Decimal  @default(0) @db.Decimal(15, 3)
  @@unique([warehouseId, productId])
  @@map("inventories")
}
```

## API / Database (nếu có)

### Cột `inventories`

| Cột | Type | Null | Mô tả |
|-----|------|------|-------|
| id | uuid | PK | |
| warehouse_id | uuid | FK → warehouses | Restrict |
| product_id | uuid | FK → products | Restrict |
| quantity | decimal(15,3) | default 0 | |
| created_at | timestamptz | | |
| updated_at | timestamptz | | |

### Indexes

- Unique: `(warehouse_id, product_id)`
- Index: `warehouse_id`, `product_id`

### Repository methods (internal)

| Method | Hành vi |
|--------|---------|
| **increaseLot** | upsert/increment lô; sync aggregate |
| **decreaseLotFefo** | phân bổ FEFO; `{ ok, available, allocations }`; sync aggregate |
| **setLotQuantity** | ghi đè qty lô (stock take); sync aggregate |
| findLotsByWarehouse / findLotsForProduct | đọc lô theo kho/SP |
| previewFefoAllocation | dry-run decreaseLotFefo |
| countExpiringLots | KPI sắp hết hạn / hết hạn (dashboard) |
| increaseStock / decreaseStock / setStock | wrapper → lot methods + trả aggregate row |
| getSystemQty | tồn của một lô (chưa có lô = 0) |
| hasStock | SP còn tồn ở lô nào không |

### ERD

```mermaid
erDiagram
    warehouses ||--o{ inventory_lots : warehouse_id
    products ||--o{ inventory_lots : product_id
    inventory_lots }o..|| inventories : syncAggregate
    warehouses ||--o{ inventories : warehouse_id
    products ||--o{ inventories : product_id
    goods_receipts }o..o{ inventory_lots : confirm_increaseLot
    goods_issues }o..o{ inventory_lots : confirm_decreaseLotFefo
```

(Dashed: logical update via app, không FK trực tiếp)

## Validation

quantity precision 3 decimals; cost from products join.

## Security

No public write path to table.

## Error Handling

FK restrict: không xóa warehouse/product còn inventory row (và thường còn documents).

## Examples

| Trước | Event | Sau |
|-------|-------|-----|
| no lot | GR increaseLot +10 | lot qty=10, aggregate=10 |
| lot=10 | GI decreaseLotFefo -3 | lot/aggregate giảm theo FEFO |
| lot=7 | ST setLotQuantity 5 | lot=5, aggregate sync |

## Design Decisions

Denormalized snapshot vs event sourcing — chọn snapshot cho MVP performance.

## Notes

Row chỉ xuất hiện sau lần nhập/điều chỉnh/set đầu tiên; SP chưa từng nhập không có row (list có thể không hiện).

## Checklist

- [x] Column list
- [x] Unique constraint
- [x] Internal mutation methods
- [x] Upstream modules listed
