-- Tồn tổng có từ trước khi có bảng lô: chuyển sang lô DEFAULT.
-- Không có lô thì hàng không xuất được, và lần nhập kế tiếp tính lại tồn tổng sẽ làm mất số cũ.
-- Chỉ áp dụng khi (kho, sản phẩm) chưa có lô nào để không nhân đôi tồn.
INSERT INTO "inventory_lots" ("id", "warehouse_id", "product_id", "lot_code", "expiry_date", "quantity", "received_at", "created_at", "updated_at")
SELECT gen_random_uuid()::text, i."warehouse_id", i."product_id", 'DEFAULT', NULL, i."quantity", i."created_at", NOW(), NOW()
FROM "inventories" i
WHERE i."quantity" > 0
  AND NOT EXISTS (
    SELECT 1 FROM "inventory_lots" l
    WHERE l."warehouse_id" = i."warehouse_id" AND l."product_id" = i."product_id"
  );
