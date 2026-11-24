-- 1a. Bộ đếm mã phiếu theo ngày (thay cho cách đếm số phiếu hiện có)
CREATE TABLE "document_sequences" (
    "key" TEXT NOT NULL,
    "value" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "document_sequences_pkey" PRIMARY KEY ("key")
);

-- Khởi tạo bộ đếm từ mã đã có, để mã mới không trùng phiếu đã tạo trong cùng ngày
INSERT INTO "document_sequences" ("key", "value", "updated_at")
SELECT prefix, MAX(seq), NOW()
FROM (
    SELECT split_part(code, '-', 1) || '-' || split_part(code, '-', 2) || '-' AS prefix,
           CAST(split_part(code, '-', 3) AS INTEGER) AS seq
    FROM (
        SELECT code FROM "goods_receipts"
        UNION ALL SELECT code FROM "goods_issues"
        UNION ALL SELECT code FROM "stock_takes"
        UNION ALL SELECT code FROM "stock_adjustments"
    ) codes
    WHERE code ~ '^[A-Z]+-[0-9]{8}-[0-9]+$'
) parsed
GROUP BY prefix
ON CONFLICT ("key") DO UPDATE SET "value" = GREATEST("document_sequences"."value", EXCLUDED."value");

-- 1b. Chốt chặn cuối: tồn kho không bao giờ âm (BR-P04)
ALTER TABLE "inventory_lots" ADD CONSTRAINT "inventory_lots_quantity_non_negative" CHECK ("quantity" >= 0);
ALTER TABLE "inventories" ADD CONSTRAINT "inventories_quantity_non_negative" CHECK ("quantity" >= 0);
