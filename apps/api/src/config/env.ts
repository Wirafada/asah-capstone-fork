import Joi from 'joi';

export interface Environment {
  NODE_ENV: 'development' | 'test' | 'production';
  PORT: number;
  CLIENT_ORIGIN: string;
}

const environmentSchema = Joi.object<Environment>({
  NODE_ENV: Joi.string()
    .valid('development', 'test', 'production')
    .default('development'),
  PORT: Joi.number().integer().min(1).max(65535).default(3000),
  CLIENT_ORIGIN: Joi.string()
    .uri({ scheme: ['http', 'https'] })
    .custom((value: string, helpers) => {
      if (new URL(value).origin !== value) {
        return helpers.error('any.invalid');
      }
      return value;
    })
    .default('http://localhost:5173'),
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
      `Invalid environment configuration: ${fields}. Check apps/api/.env.example; CLIENT_ORIGIN must be an HTTP(S) origin without a path or trailing slash.`,
    );
  }
  return {
    NODE_ENV: value.NODE_ENV,
    PORT: value.PORT,
    CLIENT_ORIGIN: value.CLIENT_ORIGIN,
  };
}
