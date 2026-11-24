# Inventory – Backend

## Overview

Backend inventory: **public read API** + **shared repository mutations** cho module chứng từ.

## Purpose

Tách read service và write helpers.

## Scope

| Public | Internal (lot-first) |
|--------|----------------------|
| GET /inventories, GET /inventories/lots | `increaseLot`, `decreaseLotFefo`, `setLotQuantity`, `findLotsByWarehouse`, `previewFefoAllocation`, `countExpiringLots` |
| | Wrappers (legacy): `increaseStock`, `decreaseStock`, `setStock` → delegate lot methods + trả aggregate row |

## Workflow

### list(query)

1. parsePagination (default sortBy `updatedAt`)
2. Build where: warehouseId, productId, search OR
3. If `lowStock`: findMany all matching → filter isLowStock → slice page
4. Else: repository findMany + count
5. mapInventory → add minStock, isLowStock, stockValue

### decreaseLotFefo (internal, primary)

```text
findLotsForProduct (expiry asc, received asc)
skip expired lots if blockExpired
allocate qty across lots (FEFO)
if remaining > 0 → { ok: false, available }
else decrement lots → syncAggregate → { ok: true, allocations }
```

Wrapper `decreaseStock`: nếu có `lotCode` → trừ một lô; không có → gọi `decreaseLotFefo`.

## Business Rules

Implemented in repository + callers (goods-issue checks ok flag).

## Technical Design

| File | Exposed |
|------|---------|
| inventory.route.js | GET only |
| inventory.service.js | list |
| inventory.repository.js | all DB ops |
| inventory.controller.js | list handler |
| inventory.validation.js | listInventorySchema |

**Importers of repository:**

- goodsReceipt.service.js
- goodsIssue.service.js
- stockTake.service.js
- stockAdjustment.service.js

## API / Database (nếu có)

[api.md](./api.md) · [database.md](./database.md)

## Validation

Zod query only.

## Security

Write methods không mount route — chỉ import nội bộ backend.

## Error Handling

list: standard error middleware.

## Examples

```javascript
await inventoryRepository.increaseLot(whId, prodId, lotCode, expiryDate, 10, tx);
// syncAggregate cập nhật inventories tự động
```

## Design Decisions

lowStock in-memory filter — refactor candidate: raw SQL `quantity <= products.min_stock`.

## Notes

Decimal → Number in mapInventory.

## Checklist

- [x] GET list works
- [x] Repository shared
- [x] lowStock documented trade-off
- [ ] SQL lowStock optimization
