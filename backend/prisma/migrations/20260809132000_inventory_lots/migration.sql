-- AlterTable products
ALTER TABLE "products" ADD COLUMN "track_expiry" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "products" ADD COLUMN "expiry_alert_days" INTEGER NOT NULL DEFAULT 30;
CREATE INDEX "products_track_expiry_idx" ON "products"("track_expiry");

-- CreateTable inventory_lots
CREATE TABLE "inventory_lots" (
    "id" TEXT NOT NULL,
    "warehouse_id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "lot_code" TEXT NOT NULL,
    "expiry_date" DATE,
    "quantity" DECIMAL(15,3) NOT NULL DEFAULT 0,
    "received_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "inventory_lots_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "inventory_lots_warehouse_id_product_id_lot_code_key" ON "inventory_lots"("warehouse_id", "product_id", "lot_code");
CREATE INDEX "inventory_lots_warehouse_id_idx" ON "inventory_lots"("warehouse_id");
CREATE INDEX "inventory_lots_product_id_idx" ON "inventory_lots"("product_id");
CREATE INDEX "inventory_lots_expiry_date_idx" ON "inventory_lots"("expiry_date");
CREATE INDEX "inventory_lots_warehouse_id_product_id_idx" ON "inventory_lots"("warehouse_id", "product_id");

ALTER TABLE "inventory_lots" ADD CONSTRAINT "inventory_lots_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "inventory_lots" ADD CONSTRAINT "inventory_lots_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AlterTable goods_receipt_items
ALTER TABLE "goods_receipt_items" ADD COLUMN "lot_code" TEXT NOT NULL DEFAULT 'DEFAULT';
ALTER TABLE "goods_receipt_items" ADD COLUMN "expiry_date" DATE;

-- CreateTable goods_issue_item_lots
CREATE TABLE "goods_issue_item_lots" (
    "id" TEXT NOT NULL,
    "goods_issue_item_id" TEXT NOT NULL,
    "inventory_lot_id" TEXT NOT NULL,
    "quantity" DECIMAL(15,3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "goods_issue_item_lots_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "goods_issue_item_lots_goods_issue_item_id_idx" ON "goods_issue_item_lots"("goods_issue_item_id");
CREATE INDEX "goods_issue_item_lots_inventory_lot_id_idx" ON "goods_issue_item_lots"("inventory_lot_id");

ALTER TABLE "goods_issue_item_lots" ADD CONSTRAINT "goods_issue_item_lots_goods_issue_item_id_fkey" FOREIGN KEY ("goods_issue_item_id") REFERENCES "goods_issue_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "goods_issue_item_lots" ADD CONSTRAINT "goods_issue_item_lots_inventory_lot_id_fkey" FOREIGN KEY ("inventory_lot_id") REFERENCES "inventory_lots"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AlterTable stock_take_items
ALTER TABLE "stock_take_items" ADD COLUMN "lot_code" TEXT NOT NULL DEFAULT 'DEFAULT';
ALTER TABLE "stock_take_items" ADD COLUMN "expiry_date" DATE;
DROP INDEX IF EXISTS "stock_take_items_stock_take_id_product_id_key";
CREATE UNIQUE INDEX "stock_take_items_stock_take_id_product_id_lot_code_key" ON "stock_take_items"("stock_take_id", "product_id", "lot_code");

-- AlterTable stock_adjustment_items
ALTER TABLE "stock_adjustment_items" ADD COLUMN "lot_code" TEXT NOT NULL DEFAULT 'DEFAULT';
ALTER TABLE "stock_adjustment_items" ADD COLUMN "expiry_date" DATE;
DROP INDEX IF EXISTS "stock_adjustment_items_stock_adjustment_id_product_id_key";
CREATE UNIQUE INDEX "stock_adjustment_items_stock_adjustment_id_product_id_lot_code_key" ON "stock_adjustment_items"("stock_adjustment_id", "product_id", "lot_code");
