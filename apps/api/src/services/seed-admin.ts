import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { AuthRepository } from '../repositories/auth.repository.js';
import { hashPassword } from './auth-crypto.js';
import { seedSchema } from '../validation/auth.js';

export async function seedAdmin(pool: Pool, input: Record<string, unknown>) {
  const { value, error } = seedSchema.validate(input, { abortEarly: false });
  if (error)
    throw new Error(
      `Konfigurasi admin belum valid: ${error.details.map((d) => d.path.join('.')).join(', ')}.`,
    );
  const admin = value as {
    ADMIN_NAME: string;
    ADMIN_EMAIL: string;
    ADMIN_PASSWORD: string;
  };
  const repo = new AuthRepository(pool);
  if (await repo.findEmail(admin.ADMIN_EMAIL)) return false;
  return repo.seed(
    randomUUID(),
    admin.ADMIN_NAME,
    admin.ADMIN_EMAIL,
    await hashPassword(admin.ADMIN_PASSWORD),
  );
}
