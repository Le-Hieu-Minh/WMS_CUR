-- Xoay vòng refresh token: các token nối tiếp của một lần đăng nhập dùng chung family_id,
-- phát hiện token cũ bị dùng lại thì hủy đúng phiên đó.
ALTER TABLE "refresh_tokens" ADD COLUMN "family_id" TEXT;
CREATE INDEX "refresh_tokens_family_id_idx" ON "refresh_tokens"("family_id");
