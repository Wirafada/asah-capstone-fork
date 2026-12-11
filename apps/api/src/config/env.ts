import Joi from 'joi';

export interface Environment {
  NODE_ENV: 'development' | 'test' | 'production';
  PORT: number;
  CLIENT_ORIGIN: string;
  ADMIN_ORIGIN: string;
  DEVELOPER_ORIGIN?: string;
  DEVELOPER_ACCESS_KEY?: string;
  DS_API_KEY?: string;
  WEB_SHELL_URL?: string;
  TRUST_PROXY: boolean | number;
}

const originSchema = Joi.string()
  .uri({ scheme: ['http', 'https'] })
  .custom((value: string, helpers) => {
    if (new URL(value).origin !== value) {
      return helpers.error('any.invalid');
    }
    return value;
  });

const trustProxySchema = Joi.any()
  .empty('')
  .custom((value: unknown, helpers) => {
    if (typeof value === 'boolean') return value;
    if (
      typeof value === 'number' &&
      Number.isInteger(value) &&
      value >= 0 &&
      value <= 10
    ) {
      return value === 0 ? false : value;
    }
    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();
      if (normalized === 'false' || normalized === '0') return false;
      if (normalized === 'true') return true;
      if (/^\d+$/.test(normalized)) {
        const hops = Number(normalized);
        if (hops >= 1 && hops <= 10) return hops;
      }
    }
    return helpers.error('any.invalid');
  })
  .default(false);

const environmentSchema = Joi.object<Environment>({
  NODE_ENV: Joi.string()
    .valid('development', 'test', 'production')
    .default('development'),
  PORT: Joi.number().integer().min(1).max(65535).default(3000),
  CLIENT_ORIGIN: originSchema.default('http://localhost:5173'),
  ADMIN_ORIGIN: originSchema.empty(''),
  DEVELOPER_ORIGIN: originSchema.empty(''),
  DEVELOPER_ACCESS_KEY: Joi.string().min(12).max(256).empty(''),
  DS_API_KEY: Joi.string().pattern(/^\S+$/).min(16).max(256).empty(''),
  WEB_SHELL_URL: Joi.string()
    .uri({ scheme: ['http', 'https'] })
    .empty(''),
  TRUST_PROXY: trustProxySchema,
}).unknown(true);

export function parseEnvironment(input: NodeJS.ProcessEnv): Environment {
  const { error, value } = environmentSchema.validate(input, {
    abortEarly: false,
  });
  if (error) {
    const fields = error.details
      .map((detail) => detail.path.join('.'))
      .join(', ');
    throw new Error(
      `Invalid environment configuration: ${fields}. Check apps/api/.env.example; origins must be HTTP(S) origins without a path or trailing slash.`,
    );
  }
  const result: Environment = {
    NODE_ENV: value.NODE_ENV,
    PORT: value.PORT,
    CLIENT_ORIGIN: value.CLIENT_ORIGIN,
    ADMIN_ORIGIN: value.ADMIN_ORIGIN ?? value.CLIENT_ORIGIN,
    TRUST_PROXY: value.TRUST_PROXY,
  };
  if (value.DEVELOPER_ORIGIN) {
    result.DEVELOPER_ORIGIN = value.DEVELOPER_ORIGIN;
  }
  if (value.DEVELOPER_ACCESS_KEY) {
    result.DEVELOPER_ACCESS_KEY = value.DEVELOPER_ACCESS_KEY;
  }
  if (value.DS_API_KEY) {
    result.DS_API_KEY = value.DS_API_KEY;
  }
  if (value.WEB_SHELL_URL) {
    result.WEB_SHELL_URL = value.WEB_SHELL_URL;
  }
  return result;
}
