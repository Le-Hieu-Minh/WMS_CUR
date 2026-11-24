import cron from 'node-cron';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { isEnabled } from './telegram.client.js';
import { telegramService } from './telegram.service.js';

export function startTelegramJobs() {
  if (env.NODE_ENV === 'test') {
    logger.debug('Telegram digest job skipped (test env)');
    return null;
  }

  if (!isEnabled()) {
    logger.info('Telegram digest job skipped (not configured)');
    return null;
  }

  if (!cron.validate(env.TELEGRAM_DIGEST_CRON)) {
    logger.warn({ cron: env.TELEGRAM_DIGEST_CRON }, 'Telegram digest cron expression is invalid');
    return null;
  }

  const task = cron.schedule(
    env.TELEGRAM_DIGEST_CRON,
    () => {
      void telegramService.sendDailyDigest();
    },
    { timezone: env.TELEGRAM_TIMEZONE, noOverlap: true }
  );

  logger.info(
    { cron: env.TELEGRAM_DIGEST_CRON, timezone: env.TELEGRAM_TIMEZONE },
    'Telegram digest job started'
  );
  return task;
}
