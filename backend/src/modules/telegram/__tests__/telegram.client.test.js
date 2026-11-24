import { afterEach, jest } from '@jest/globals';
import { env } from '../../../config/env.js';
import { isEnabled, sendMessage } from '../telegram.client.js';

const originalToken = env.TELEGRAM_BOT_TOKEN;
const originalChatId = env.TELEGRAM_CHAT_ID;

afterEach(() => {
  env.TELEGRAM_BOT_TOKEN = originalToken;
  env.TELEGRAM_CHAT_ID = originalChatId;
  jest.restoreAllMocks();
});

describe('telegram.client', () => {
  it('is disabled when token or chat id is missing', () => {
    env.TELEGRAM_BOT_TOKEN = '';
    env.TELEGRAM_CHAT_ID = '';
    expect(isEnabled()).toBe(false);
  });

  it('skips sendMessage when not configured', async () => {
    env.TELEGRAM_BOT_TOKEN = '';
    env.TELEGRAM_CHAT_ID = '';
    const fetchMock = jest.spyOn(global, 'fetch');

    await expect(sendMessage('hello')).resolves.toEqual({ skipped: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('posts HTML message to Telegram Bot API', async () => {
    env.TELEGRAM_BOT_TOKEN = 'bot-token';
    env.TELEGRAM_CHAT_ID = '-100123';
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true, result: { message_id: 1 } }),
    });

    await expect(sendMessage('<b>hi</b>')).resolves.toMatchObject({ ok: true });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.telegram.org/botbot-token/sendMessage');
    expect(JSON.parse(options.body)).toMatchObject({
      chat_id: '-100123',
      text: '<b>hi</b>',
      parse_mode: 'HTML',
    });
  });

  it('throws when Telegram returns an error payload', async () => {
    env.TELEGRAM_BOT_TOKEN = 'bot-token';
    env.TELEGRAM_CHAT_ID = '1';
    jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({ ok: false, description: 'Bad Request: chat not found' }),
    });

    await expect(sendMessage('hi')).rejects.toThrow('chat not found');
  });
});
