import pino from 'pino';
import { LOG_REDACT } from '../logger.js';

describe('LOG_REDACT', () => {
  it('removes credentials from request and response logs', () => {
    let output = '';
    const logger = pino({ redact: LOG_REDACT }, { write: (line) => { output += line; } });
    logger.info({
      req: { headers: { authorization: 'Bearer TOKEN-1', cookie: 'sid=TOKEN-2', 'user-agent': 'UA' } },
      res: { headers: { 'set-cookie': 'sid=TOKEN-3' } },
    });
    expect(output).not.toMatch(/TOKEN-/);
    expect(output).toContain('UA');
  });
});
