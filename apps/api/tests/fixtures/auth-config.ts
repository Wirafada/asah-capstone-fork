import type { AuthConfig } from '../../src/config/auth-env.js';

// Synthetic test settings only. Never used by the server or CLI commands.
export const authConfig: AuthConfig = {
  DATABASE_URL: 'postgresql://test:test@localhost:5432/auth_test_fixture',
  JWT_SECRET: 'test-only-signing-key-not-for-use-outside-tests',
  JWT_ISSUER: 'auth-test',
  JWT_AUDIENCE: 'auth-test-web',
  ACCESS_TOKEN_TTL_SECONDS: 900,
  REFRESH_TOKEN_TTL_SECONDS: 604800,
  PASSWORD_RESET_TTL_SECONDS: 1800,
  SMTP_HOST: 'smtp.example.test',
  SMTP_PORT: 587,
  SMTP_SECURE: false,
  SMTP_REQUIRE_TLS: true,
  MAIL_FROM: 'admin@example.test',
  rates: Object.fromEntries(
    ['LOGIN', 'RECOVERY', 'REFRESH', 'CHANGE_PASSWORD', 'RESET_PASSWORD'].map(
      (key) => [key, { limit: 100, windowMs: 60000 }],
    ),
  ) as AuthConfig['rates'],
};
