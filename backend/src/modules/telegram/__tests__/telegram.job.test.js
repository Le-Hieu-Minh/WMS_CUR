import { startTelegramJobs } from '../telegram.job.js';

describe('telegram.job', () => {
  it('does not start cron in test env', () => {
    expect(process.env.NODE_ENV).toBe('test');
    expect(startTelegramJobs()).toBeNull();
  });
});
