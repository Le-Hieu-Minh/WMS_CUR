import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { successResponse } from '../../utils/apiResponse.js';
import { prisma } from '../../config/database.js';
import { logger } from '../../config/logger.js';
import { createReadinessHandler } from './readiness.js';

const router = Router();

/**
 * @swagger
 * /health:
 *   get:
 *     summary: Health check
 *     tags: [Health]
 *     security: []
 *     responses:
 *       200:
 *         description: Server is healthy
 */
router.get(
  '/',
  asyncHandler(async (_req, res) => {
    successResponse(res, {
      status: 'ok',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
    });
  })
);

/**
 * @swagger
 * /health/ready:
 *   get:
 *     summary: Readiness check (có truy vấn DB)
 *     tags: [Health]
 *     security: []
 *     responses:
 *       200:
 *         description: Server và DB sẵn sàng
 *       503:
 *         description: Không kết nối được DB
 */
router.get(
  '/ready',
  createReadinessHandler(() => prisma.$queryRaw`SELECT 1`, logger)
);

export default router;
