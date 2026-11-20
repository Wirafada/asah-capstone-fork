import { Pool } from 'pg';
import { expect, it, vi } from 'vitest';
import { createAuthService } from '../src/services/auth.service.js';
import { createMailer } from '../src/services/mailer.js';
import { authConfig } from './fixtures/auth-config.js';

it('does not create an SMTP transport or reset tokens when recovery is disabled', async () => {
  const config = { ...authConfig };
  delete config.SMTP_HOST;
  delete config.SMTP_PORT;
  delete config.SMTP_SECURE;
  delete config.SMTP_REQUIRE_TLS;
  delete config.MAIL_FROM;
  expect(createMailer(config)).toBeUndefined();
  const pool = new Pool({ connectionString: config.DATABASE_URL });
  const query = vi.spyOn(pool, 'query').mockImplementation(() => {
    throw new Error('Unexpected database access');
  });
  try {
    const service = createAuthService(
      pool,
      config,
      'http://localhost:5173',
      undefined,
    );
    expect(service.recoveryAvailable).toBe(false);
    await expect(
      service.requestReset('admin@example.test'),
    ).rejects.toMatchObject({ status: 503, code: 'RECOVERY_UNAVAILABLE' });
    expect(query).not.toHaveBeenCalled();
  } finally {
    query.mockRestore();
    await pool.end();
  }
});
