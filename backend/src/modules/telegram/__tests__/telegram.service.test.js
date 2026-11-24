import { afterEach, jest } from '@jest/globals';
import { env } from '../../../config/env.js';
import { telegramService } from '../telegram.service.js';

const originalToken = env.TELEGRAM_BOT_TOKEN;
const originalChatId = env.TELEGRAM_CHAT_ID;

function flush() {
  return new Promise((resolve) => setImmediate(resolve));
}

afterEach(() => {
  env.TELEGRAM_BOT_TOKEN = originalToken;
  env.TELEGRAM_CHAT_ID = originalChatId;
  jest.restoreAllMocks();
});

const sampleReceipt = {
  code: 'GR-1',
  warehouse: { name: 'Kho A' },
  items: [{ quantity: 2 }],
};

describe('telegram.service', () => {
  it('skips notify when Telegram is not configured', async () => {
    env.TELEGRAM_BOT_TOKEN = '';
    env.TELEGRAM_CHAT_ID = '';

    await expect(telegramService.notifyConfirmed('goods-receipt', sampleReceipt)).resolves.toEqual({
      skipped: true,
    });
  });

  it('does not throw when Telegram send fails', async () => {
    env.TELEGRAM_BOT_TOKEN = 'bot-token';
    env.TELEGRAM_CHAT_ID = '1';
    jest.spyOn(global, 'fetch').mockRejectedValue(new Error('network down'));

    await expect(telegramService.notifyConfirmed('goods-receipt', sampleReceipt)).resolves.toEqual({
      failed: true,
    });
  });

  it('afterConfirm notifies and checks low stock for goods issues', async () => {
    const confirmed = jest.spyOn(telegramService, 'notifyConfirmed').mockResolvedValue({});
    const lowStock = jest.spyOn(telegramService, 'notifyLowStock').mockResolvedValue({});
    const issue = { code: 'GI-1', items: [{ productId: 'p1' }] };

    telegramService.afterConfirm('goods-issue', issue);
    await flush();

    expect(confirmed).toHaveBeenCalledWith('goods-issue', issue);
    expect(lowStock).toHaveBeenCalledWith(issue);
  });

  it('afterConfirm checks low stock only for adjustment decreases', async () => {
    jest.spyOn(telegramService, 'notifyConfirmed').mockResolvedValue({});
    const lowStock = jest.spyOn(telegramService, 'notifyLowStock').mockResolvedValue({});
    const doc = {
      code: 'SA-1',
      items: [
        { type: 'INCREASE', productId: 'p1' },
        { type: 'DECREASE', productId: 'p2' },
      ],
    };

    telegramService.afterConfirm('stock-adjustment', doc);
    await flush();

    expect(lowStock).toHaveBeenCalledWith({
      ...doc,
      items: [{ type: 'DECREASE', productId: 'p2' }],
    });
  });

  it('afterConfirm swallows notify errors so document confirm still succeeds', async () => {
    jest.spyOn(telegramService, 'notifyConfirmed').mockRejectedValue(new Error('boom'));

    expect(() => telegramService.afterConfirm('goods-receipt', sampleReceipt)).not.toThrow();
    await flush();
  });
});
