import { z } from 'zod';

const uuid = z.string().uuid('ID không hợp lệ');

export const listInventorySchema = z.object({
  query: z.object({
    page: z.coerce.number().int().positive().optional(),
    limit: z.coerce.number().int().positive().max(100).optional(),
    search: z.string().optional(),
    warehouseId: uuid.optional(),
    productId: uuid.optional(),
    lowStock: z
      .enum(['true', 'false'])
      .optional()
      .transform((v) => v === 'true'),
    sortBy: z.enum(['quantity', 'updatedAt', 'createdAt']).optional(),
    sortOrder: z.enum(['asc', 'desc']).optional(),
  }),
});

export const listInventoryLotsSchema = z.object({
  query: z.object({
    page: z.coerce.number().int().positive().optional(),
    limit: z.coerce.number().int().positive().max(100).optional(),
    search: z.string().optional(),
    warehouseId: uuid.optional(),
    productId: uuid.optional(),
    expiryStatus: z.enum(['NEAR_EXPIRY', 'EXPIRED', 'OK']).optional(),
    sortBy: z.enum(['quantity', 'expiryDate', 'lotCode', 'updatedAt']).optional(),
    sortOrder: z.enum(['asc', 'desc']).optional(),
  }),
});
