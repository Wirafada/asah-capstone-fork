import Joi from 'joi';

export const rateNames = [
  'LOGIN',
  'RECOVERY',
  'REFRESH',
  'CHANGE_PASSWORD',
  'RESET_PASSWORD',
] as const;
export type RateName = (typeof rateNames)[number];
export interface AuthConfig {
  DATABASE_URL: string;
  JWT_SECRET: string;
  JWT_ISSUER: string;
  JWT_AUDIENCE: string;
  ACCESS_TOKEN_TTL_SECONDS: number;
  REFRESH_TOKEN_TTL_SECONDS: number;
  PASSWORD_RESET_TTL_SECONDS: number;
  SMTP_HOST?: string;
  SMTP_PORT?: number;
  SMTP_SECURE?: boolean;
  SMTP_REQUIRE_TLS?: boolean;
  SMTP_USER?: string;
  SMTP_PASSWORD?: string;
  MAIL_FROM?: string;
  rates: Record<RateName, { limit: number; windowMs: number }>;
}

export const databaseUrlSchema = Joi.string()
  .uri({ scheme: ['postgres', 'postgresql'] })
  .required();

export function readConfig<T>(
  schema: Joi.ObjectSchema<T>,
  input: NodeJS.ProcessEnv,
): T {
  const { value, error } = schema.validate(input, {
    abortEarly: false,
    stripUnknown: true,
  });
  if (error) {
    const fields = error.details.flatMap((detail) => {
      if (detail.path.length) return [detail.path.join('.')];
      const missing: unknown = detail.context?.missing;
      if (Array.isArray(missing))
        return missing.filter(
          (field): field is string => typeof field === 'string',
        );
      return ['kelengkapan konfigurasi'];
    });
    throw new Error(
      `Konfigurasi belum valid: ${[...new Set(fields)].join(', ')}. Periksa apps/api/.env.example.`,
    );
  }
  return value;
}

export function parseAuthEnvironment(input: NodeJS.ProcessEnv): AuthConfig {
  const fields: Record<string, Joi.Schema> = {
    DATABASE_URL: databaseUrlSchema,
    JWT_SECRET: Joi.string()
      .custom((value: string, helpers) =>
        Buffer.byteLength(value, 'utf8') >= 32
          ? value
          : helpers.error('any.invalid'),
      )
      .required(),
    JWT_ISSUER: Joi.string().required(),
    JWT_AUDIENCE: Joi.string().required(),
    ACCESS_TOKEN_TTL_SECONDS: Joi.number().integer().valid(900).default(900),
    REFRESH_TOKEN_TTL_SECONDS: Joi.number()
      .integer()
      .valid(604800)
      .default(604800),
    PASSWORD_RESET_TTL_SECONDS: Joi.number()
      .integer()
      .valid(1800)
      .default(1800),
    SMTP_HOST: Joi.string().hostname().empty(''),
    SMTP_PORT: Joi.number().integer().min(1).max(65535).empty(''),
    SMTP_SECURE: Joi.boolean().empty(''),
    SMTP_REQUIRE_TLS: Joi.boolean().empty(''),
    SMTP_USER: Joi.string().empty(''),
    SMTP_PASSWORD: Joi.string().empty(''),
    MAIL_FROM: Joi.string()
      .email({ tlds: { allow: false } })
      .empty(''),
  };
  for (const name of rateNames) {
    fields[`${name}_RATE_LIMIT`] = Joi.number()
      .integer()
      .positive()
      .max(100000)
      .required();
    fields[`${name}_RATE_WINDOW_SECONDS`] = Joi.number()
      .integer()
      .positive()
      .max(86400)
      .required();
  }
  const values = readConfig(
    Joi.object(fields)
      .and(
        'SMTP_HOST',
        'SMTP_PORT',
        'SMTP_SECURE',
        'SMTP_REQUIRE_TLS',
        'MAIL_FROM',
      )
      .and('SMTP_USER', 'SMTP_PASSWORD')
      .with('SMTP_USER', 'SMTP_HOST'),
    input,
  ) as Record<string, unknown>;
  if (
    input.NODE_ENV === 'production' &&
    values.SMTP_HOST &&
    !values.SMTP_SECURE &&
    !values.SMTP_REQUIRE_TLS
  ) {
    throw new Error(
      'SMTP_SECURE atau SMTP_REQUIRE_TLS wajib diaktifkan dalam production.',
    );
  }
  const rates = Object.fromEntries(
    rateNames.map((name) => [
      name,
      {
        limit: values[`${name}_RATE_LIMIT`] as number,
        windowMs: (values[`${name}_RATE_WINDOW_SECONDS`] as number) * 1000,
      },
    ]),
  ) as AuthConfig['rates'];
  const config = Object.fromEntries(
    Object.entries(values).filter(([key]) => !key.includes('_RATE_')),
  );
  return { ...config, rates } as unknown as AuthConfig;
}
